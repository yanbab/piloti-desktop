import { Bus } from "@domicile-desktop/sdk/system";
import type { Piloti } from "@/platform/shared/piloti";
import { keyfileSettingsBackend, setSettingsBackend } from "@/core/state/settings";
import { createDconfSettingsBackend, dconfChangedPaths, routeSettingsBackend, type DconfHost } from "@/core/config/dconf-settings-backend";
import { GSETTINGS_LINKS_PATH, linkSettingsBackend, parseGSettingsLinks } from "@/core/config/gsettings-links";
import { desktopSchemaKeys } from "@/core/config/piloti-settings-ini";
import type { SettingChange, SettingsBackend } from "@/core/ports/settings";
import { runText } from "./exec";

/** What the shell's `piloti` and an app module both have. */
type DconfSystem = {
  processes: Pick<Piloti["processes"], "run">;
  dbus: Pick<Piloti["dbus"], "match">;
};

const DESKTOP_ROOT = "/org/piloti/desktop/";
const DESKTOP_SCHEMA = "org.piloti.desktop";
const isDesktopSchema = (schema: string) =>
  schema === DESKTOP_SCHEMA || schema.startsWith(`${DESKTOP_SCHEMA}.`);

async function ok(piloti: DconfSystem, argv: readonly string[]): Promise<boolean> {
  try {
    return (await piloti.processes.run(argv)).match({ Ok: (r) => r.code === 0, Err: () => false });
  } catch {
    return false;
  }
}

/**
 * dconf's command line through Domicile's processes. Changes are heard as a
 * GNOME app hears them, from dconf's signal on the session bus: no process stays.
 */
export function nativeDconfHost(piloti: DconfSystem): DconfHost {
  return {
    dump: (dir) => runText(piloti, ["dconf", "dump", dir]),
    // `run` has no stdin: the text goes through sh as an argument, unquoted.
    load: (dir, keyfile) =>
      ok(piloti, ["sh", "-c", 'printf "%s" "$1" | dconf load "$2"', "sh", keyfile, dir]),
    reset: (path) => ok(piloti, ["dconf", "reset", path]),
    read: async (path) => {
      const out = await runText(piloti, ["dconf", "read", path]);
      return out === null || out.trim() === "" ? null : out.trim();
    },
    watch(dir, onPath) {
      let stopped = false;
      let stop: (() => void) | undefined;
      // Without it, changes made elsewhere apply at next start.
      const deaf = (why: unknown) => console.warn("[piloti] cannot hear dconf:", why);
      void piloti.dbus
        .match({ bus: Bus.Session, interface: "ca.desrt.dconf.Writer", member: "Notify" })
        .then((result) =>
          result.match({
            Err: async (e) => deaf(e.message),
            Ok: async (listening) => {
              if (stopped) return listening.stop();
              stop = listening.stop;
              const reader = listening.items.getReader();
              for (;;) {
                const next = await reader.read();
                if (next.done) return;
                // `Missed` (the compositor restarted) has no signal.
                const signal = "item" in next.value ? next.value.item : undefined;
                for (const path of dconfChangedPaths(signal?.body ?? [])) {
                  if (path.startsWith(dir)) onPath(path);
                }
              }
            },
          }),
        )
        .catch(deaf);
      return () => {
        stopped = true;
        stop?.();
      };
    },
  };
}

const GNOME_ROOT = "/org/gnome/desktop/";

type Options = {
  home: string;
  exists: (path: string) => Promise<boolean>;
  readText: (path: string) => Promise<string | null>;
};

/**
 * Where the desktop settings live on Linux, then the GNOME keys they are linked
 * to (`gsettings-links.ini`). Called before the shell renders.
 */
export async function selectNativeSettingsBackend(
  piloti: DconfSystem,
  options: Options,
): Promise<"dconf" | "keyfile"> {
  // Each reads dconf with its own process: both at once.
  const [own, link] = await Promise.all([
    desktopBackend(piloti, options),
    gnomeLinks(piloti, options.readText),
  ]);
  const backend = own ?? keyfileSettingsBackend();
  setSettingsBackend(link?.(backend) ?? backend);
  return own ? "dconf" : "keyfile";
}

/**
 * The same for an app module, which only reads: dconf and its links, or `null`
 * without Piloti's schema. Copying settings.ini there is the shell's job.
 */
export async function loadNativeDesktopBackend(
  piloti: DconfSystem,
  options: Options,
): Promise<SettingsBackend | null> {
  const [own, link] = await Promise.all([
    installedDconf(piloti, options),
    gnomeLinks(piloti, options.readText),
  ]);
  return own ? (link?.(own) ?? own) : null;
}

/** Adds the linked keys to a backend; null without the list or without dconf. */
async function gnomeLinks(
  piloti: DconfSystem,
  readText: Options["readText"],
): Promise<((base: SettingsBackend) => SettingsBackend) | null> {
  const text = await readText(GSETTINGS_LINKS_PATH).catch(() => null);
  const links = text ? parseGSettingsLinks(text) : [];
  if (links.length === 0) return null;
  const kinds = new Map(links.map(({ target }) => [`${target.schema}\0${target.key}`, target.kind]));
  const gnome = createDconfSettingsBackend(nativeDconfHost(piloti), {
    root: GNOME_ROOT,
    kindOf: (schema, key) => kinds.get(`${schema}\0${key}`),
  });
  if (!(await gnome.preload())) return null;
  return (base) =>
    linkSettingsBackend({
      base,
      gnome,
      links,
      toggle: { schema: `${DESKTOP_SCHEMA}.system`, key: "sync-gnome-settings" },
    });
}

/** Piloti's dconf settings, if its schema is installed (the .deb ships it). */
async function installedDconf(piloti: DconfSystem, options: Options) {
  // A file check, not `gsettings list-schemas` (a process, ~150 ms at start).
  const schemaDirs = [`${options.home}/.local/share`, "/usr/local/share", "/usr/share"].map(
    (dir) => `${dir}/glib-2.0/schemas/${DESKTOP_SCHEMA}.gschema.xml`,
  );
  const installed = (await Promise.all(schemaDirs.map(options.exists))).some(Boolean);
  if (!installed) return null;

  const kinds = new Map(desktopSchemaKeys().map(({ schema, key, kind }) => [`${schema}\0${key}`, kind]));
  const dconf = createDconfSettingsBackend(nativeDconfHost(piloti), {
    root: DESKTOP_ROOT,
    kindOf: (schema, key) => kinds.get(`${schema}\0${key}`),
  });
  if (!(await dconf.preload())) return null;
  return dconf;
}

/**
 * When Piloti's schema is installed, the desktop
 * settings live in dconf, seen by `gsettings` and dconf-editor; the first time,
 * settings.ini's values are copied there. Otherwise (dev build, no dconf),
 * null: everything stays in the keyfiles.
 */
async function desktopBackend(
  piloti: DconfSystem,
  options: Options,
): Promise<SettingsBackend | null> {
  const dconf = await installedDconf(piloti, options);
  if (!dconf) return null;

  const keyfile = keyfileSettingsBackend();
  const nothingSet = desktopSchemaKeys().every(({ schema, key }) => dconf.read(schema, key) === undefined);
  if (nothingSet) {
    const fromFile: SettingChange[] = [];
    for (const { schema, key } of desktopSchemaKeys()) {
      const value = keyfile.read(schema, key);
      if (value !== undefined) fromFile.push({ schema, key, value });
    }
    if (fromFile.length > 0) {
      dconf.writeBatch(fromFile);
      await dconf.flushNow();
      console.info(`[piloti] settings: copied ${fromFile.length} keys from settings.ini to dconf`);
    }
  }
  return routeSettingsBackend((schema) => (isDesktopSchema(schema) ? "primary" : "fallback"), dconf, keyfile);
}
