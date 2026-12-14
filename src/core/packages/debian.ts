/**
 * Debian's packages, through dpkg and apt. Reading needs no rights. Changes run
 * `piloti-packages` (rootfs/usr/libexec/piloti-desktop/) with `pkexec`: the
 * desktop's password prompt (`org.piloti.desktop.packages`), each time.
 *
 * apt and not PackageKit: Piloti already uses it for local `.deb` files, it is
 * on every Debian, and its simulation says exactly what will change (a removal
 * can install other packages). PackageKit would add a daemon and a dependency.
 */
import { aptAdminLabel, aptAdminScript } from "@/core/apt/apt-privilege";
import {
  aptErrorLine,
  aptFailure,
  parseDep11Ids,
  controlDescription,
  controlTags,
  DESKTOP_PACKAGES,
  DPKG_LIST_FORMAT,
  formatBytes,
  looksLikeApp,
  markInstalledApps,
  PACKAGE_NAME_RE,
  parseAptSearch,
  parseAptSimulation,
  parseAptStatus,
  parseAptUpgradable,
  parseAptUris,
  parseControl,
  parseDesktopKeys,
  parseDpkgList,
  parseDpkgOwners,
  rankHits,
  withoutArch,
  type AptFailure,
} from "@/core/packages/apt-parse";
import { runLines } from "@/core/packages/run-lines";
import {
  SIMPLE_PLAN,
  type PackageAction,
  type PackageDetails,
  type PackageEntry,
  type PackageFact,
  type PackageHost,
  type PackagePlan,
  type PackageResult,
  type PackageRunOptions,
  type PackageSource,
} from "@/core/ports/package-source";
import { _, getLocale } from "@/core/util/i18n";
import { runText } from "@/core/util/run-command";

const ID = "debian";
const HELPER = "/usr/libexec/piloti-desktop/piloti-packages";
/** The words of their output are read: never in the user's language. */
const IN_ENGLISH = ["env", "LC_ALL=C.UTF-8"] as const;
/** Enough to find anything; each one's record is read to know whether it is an app. */
const MAX_HITS = 200;

const FAILURES: Record<Exclude<AptFailure, null>, string> = {
  locked: "Another program is installing software. Try again when it has finished.",
  interrupted: "An installation was interrupted. Repair it first.",
  offline: "Could not download: check the network connection.",
  missing: "This package is not in the software repositories.",
  broken: "Some packages this needs cannot be installed.",
  space: "Not enough free disk space.",
};

const explain = (output: string): string | undefined => {
  const failure = aptFailure(output);
  return failure ? _(FAILURES[failure]) : aptErrorLine(output);
};

/** The helper's arguments; `null` for what it does not do. */
export function helperArgs(action: PackageAction, options: { noRemove?: boolean } = {}): string[] | null {
  const keep = options.noRemove ? ["--no-remove"] : [];
  switch (action.kind) {
    case "install":
      return ["install", ...keep, action.entry.id];
    case "remove":
      return [action.deleteData ? "purge" : "remove", action.entry.id];
    case "update":
      return ["update-only", ...keep, action.id];
    case "update-all":
      return [action.offline ? "offline-prepare" : "upgrade"];
    case "cancel-offline":
      return ["offline-cancel"];
    case "install-file":
      return ["install-file", action.path];
    case "repair":
      return ["repair"];
    case "refresh":
      return null;
  }
}

/** The same request for `apt-get -s`. */
function aptArgs(action: PackageAction): string[] | null {
  switch (action.kind) {
    case "install":
      return ["install", "--", action.entry.id];
    case "remove":
      return [action.deleteData ? "purge" : "remove", "--", action.entry.id];
    case "update":
      return ["install", "--only-upgrade", "--", action.id];
    case "update-all":
      return ["upgrade"];
    case "install-file":
      return ["install", "--", action.path];
    default:
      return null;
  }
}

/** A name or a path that could be read as an option, a removal (`vim-`) or several lines is refused. */
export function isSafeAction(action: PackageAction): boolean {
  if (action.kind === "install" || action.kind === "remove") return PACKAGE_NAME_RE.test(action.entry.id);
  if (action.kind === "update") return PACKAGE_NAME_RE.test(action.id);
  if (action.kind === "install-file") {
    return /^\/[^\0\r\n]+\.deb$/i.test(action.path);
  }
  return true;
}

/**
 * The ids lines of the DEP-11 catalogs apt downloads when the `appstream`
 * package is installed (its `50appstream` apt configuration). `apt-helper
 * cat-file` reads them however apt stored them (plain, gz, lz4, xz...).
 */
const DEP11_IDS =
  'for f in /var/lib/apt/lists/*_dep11_Components-*.yml*; do [ -e "$f" ] && /usr/lib/apt/apt-helper cat-file "$f"; done 2>/dev/null | grep -E "^(---|ID:|Package:)"; exit 0';

const invalid = () => ({ ok: false, error: _("Invalid package name") });

export function createDebianSource(host: PackageHost): PackageSource {
  const read = (argv: readonly string[]) => runText(host, argv);

  /** Output even when it ends with an error: apt says why on stderr. */
  const ask = async (argv: readonly string[]): Promise<{ ok: boolean; stdout: string; all: string }> => {
    try {
      return (await host.processes.run([...IN_ENGLISH, ...argv])).match({
        Ok: (ran) => ({ ok: ran.code === 0, stdout: ran.stdout, all: `${ran.stdout}\n${ran.stderr}` }),
        Err: (error) => ({ ok: false, stdout: "", all: String(error) }),
      });
    } catch (error) {
      return { ok: false, stdout: "", all: String(error) };
    }
  };

  /** What the last plan of an action found, so that running it keeps to it. */
  const planned = new Map<string, boolean>();
  const planKey = (action: PackageAction) => JSON.stringify(helperArgs(action));

  /** Names, sections and tags of packages found by a search. */
  const describe = async (ids: readonly string[]) => {
    const out = ids.length ? await read(["apt-cache", "show", "--no-all-versions", "--", ...ids]) : "";
    return new Map(parseControl(out ?? "").map((record) => [record.get("Package")!, record]));
  };

  /** By name without architecture: a search finds `libc6`, dpkg has `libc6:amd64`. */
  let installed = new Map<string, PackageEntry>();
  /** Read once, and again after `apt-get update`. */
  let appIds: Promise<ReadonlyMap<string, string>> | null = null;

  return {
    id: ID,
    name: "Debian",
    title: "System Packages",
    can: { links: ["apt"], deleteData: "Remove configuration files", installFile: ["deb"], libraries: true, offlineUpdates: true },

    async probe() {
      const out = await read([
        "sh",
        "-c",
        'command -v dpkg-query >/dev/null && command -v apt-get >/dev/null || exit 1; [ -n "$(dpkg --audit 2>/dev/null)" ] && echo interrupted; [ -n "$(ls /var/lib/dpkg/updates 2>/dev/null)" ] && echo interrupted; [ "$(readlink /system-update 2>/dev/null)" = /var/lib/piloti/offline-update ] && echo offline; exit 0',
      ]);
      return {
        available: out !== null,
        interrupted: Boolean(out?.includes("interrupted")),
        offlinePending: Boolean(out?.includes("offline")),
      };
    },

    async listInstalled() {
      const [list, owners, keys] = await Promise.all([
        read(["dpkg-query", "-W", "-f", DPKG_LIST_FORMAT]),
        ask(["dpkg", "-S", "/usr/share/applications/*.desktop"]),
        read([
          "sh",
          "-c",
          'grep -HE "^(\\[|Type=|Name(\\[$1\\])?=|Icon=|NoDisplay=|Hidden=|OnlyShowIn=)" /usr/share/applications/*.desktop; exit 0',
          "sh",
          getLocale(),
        ]),
      ]);
      const entries = markInstalledApps(
        parseDpkgList(list ?? "", ID),
        parseDpkgOwners(owners.stdout),
        parseDesktopKeys(keys ?? "", getLocale()),
      );
      installed = new Map(entries.map((entry) => [withoutArch(entry.id), entry]));
      return entries;
    },

    async listUpdates() {
      const ran = await ask(["apt", "list", "--upgradable"]);
      if (!ran.ok) throw new Error(explain(ran.all) ?? _("Could not check system updates"));
      return parseAptUpgradable(ran.stdout);
    },

    async search(query, signal) {
      // Its words are regular expressions for apt-cache: taken literally here.
      const words = query.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.[\]{}()*+?^$|\\]/g, "\\$&"));
      if (words.join("").length < 2) return [];
      const out = await read(["apt-cache", "search", "--", ...words]);
      if (signal?.aborted) return [];
      const hits = rankHits(parseAptSearch(out ?? ""), query).slice(0, MAX_HITS);
      const records = await describe(hits.map((hit) => hit.id));
      return hits.map((hit): PackageEntry => {
        const here = installed.get(withoutArch(hit.id));
        if (here) return here;
        const record = records.get(withoutArch(hit.id));
        const app = record && looksLikeApp(hit.id, record.get("Section"), controlTags(record));
        return {
          source: ID,
          id: hit.id,
          name: hit.id,
          summary: hit.summary,
          version: record?.get("Version"),
          installed: false,
          kind: app ? "app" : "other",
          ...(app ? { icon: hit.id } : {}),
        };
      });
    },

    async details(entry): Promise<PackageDetails> {
      const argv = entry.installed
        ? ["dpkg-query", "-s", "--", entry.id]
        : ["apt-cache", "show", "--no-all-versions", "--", entry.id];
      // apt-cache has the translated description, dpkg the installed version's size.
      const [own, translated] = await Promise.all([
        read([...IN_ENGLISH, ...argv]),
        entry.installed ? read(["apt-cache", "show", "--no-all-versions", "--", entry.id]) : null,
      ]);
      const record = parseControl(own ?? "")[0];
      const shown = parseControl(translated ?? "")[0] ?? (await describe([entry.id])).get(withoutArch(entry.id)) ?? record;
      if (!record) return { facts: [] };
      const facts: PackageFact[] = [];
      const add = (label: string, value: string | undefined) => value && facts.push({ label, value });
      add("Section", record.get("Section"));
      add("Architecture", record.get("Architecture"));
      const size = Number(record.get("Installed-Size"));
      add("Size", size ? formatBytes(size * 1024) : undefined);
      if (!entry.installed) {
        const download = Number(record.get("Size"));
        add("Download", download ? formatBytes(download) : undefined);
      }
      add("Maintainer", record.get("Maintainer")?.replace(/\s*<[^>]*>/, ""));
      return {
        description: shown ? controlDescription(shown).text : undefined,
        homepage: record.get("Homepage"),
        facts,
      };
    },

    async plan(action): Promise<PackagePlan> {
      const args = aptArgs(action);
      if (!args) return SIMPLE_PLAN;
      if (!isSafeAction(action)) return { ...SIMPLE_PLAN, confirm: true, error: invalid().error };
      const [simulation, uris] = await Promise.all([
        ask(["apt-get", "-s", ...args]),
        ask(["apt-get", "-y", "--print-uris", ...args]),
      ]);
      if (!simulation.ok) {
        return { ...SIMPLE_PLAN, confirm: true, error: explain(simulation.all) ?? _("Command failed") };
      }
      const { changes, essential } = parseAptSimulation(simulation.stdout);
      const removed = changes.filter((c) => c.change === "remove").map((c) => withoutArch(c.name));
      const bytes = parseAptUris(uris.stdout);
      planned.set(planKey(action), removed.length === 0);
      return {
        changes,
        confirm: true,
        essential: [
          ...new Set([
            ...essential,
            ...(action.kind === "remove" && action.entry.protection === "essential" ? [action.entry.name] : []),
          ]),
        ],
        desktop: removed.filter((name) => DESKTOP_PACKAGES.has(name)),
        ...(bytes ? { downloadSize: formatBytes(bytes) } : {}),
      };
    },

    appIds() {
      appIds ??= read(["sh", "-c", DEP11_IDS]).then((out) => parseDep11Ids(out ?? ""));
      return appIds;
    },

    describe(action) {
      const args = helperArgs(action);
      return args ? `pkexec piloti-packages ${args.join(" ")}` : aptAdminLabel("update");
    },

    async run(action, options = {}): Promise<PackageResult> {
      if (!isSafeAction(action)) return invalid();
      const args = helperArgs(action, { noRemove: planned.get(planKey(action)) });
      planned.delete(planKey(action));
      if (action.kind === "refresh") appIds = null;
      return args
        ? runHelper(host, args, options)
        : finish(await runLines(host, ["sh", "-c", aptAdminScript("update")], options), options);
    },
  };
}

const finish = ({ code, output, canceled }: { code: number | null; output: string; canceled: boolean }, { signal }: PackageRunOptions): PackageResult => {
  if (code === 0) return { ok: true };
  // pkexec: 126 when the prompt is dismissed, 127 when it could not authorize or start.
  if (code === 126 || code === 130 || (canceled && signal?.aborted)) return { ok: false, canceled: true };
  if (code === 127) return { ok: false, error: _("The administrator's password is needed to change system packages.") };
  return { ok: false, error: explain(output) ?? output.trim().split("\n").pop() ?? _("Command failed") };
};

/**
 * Runs the helper: the download fills the first half of the bar, dpkg the rest.
 * Canceling writes to it (once root, it cannot be stopped from here), and only
 * the download can be.
 */
async function runHelper(host: PackageHost, args: string[], options: PackageRunOptions): Promise<PackageResult> {
  let failure = "";
  const ran = await runLines(host, ["pkexec", HELPER, ...args], {
    signal: options.signal,
    cancelWith: "cancel\n",
    onUpdate: (update) => {
      const status = parseAptStatus(update.line);
      if (!status) {
        const waiting = /^Waiting for cache lock/.test(update.line);
        options.onUpdate?.({ ...update, progress: null, status: waiting ? _("Waiting for another program to finish installing…") : "" });
        return;
      }
      if (status.kind === "error") {
        failure ||= status.text;
        options.onUpdate?.({ line: status.text, stream: "stderr", progress: null });
        return;
      }
      const download = status.kind === "download";
      options.onUpdate?.({
        line: status.text,
        // apt repeats itself here: one line of the log that changes.
        row: download ? "download" : "configure",
        progress: Math.round(download ? status.percent / 2 : 50 + status.percent / 2),
        cancelable: download,
      });
    },
  });
  const result = finish(ran, options);
  return result.ok || result.canceled || !failure ? result : { ...result, error: failure };
}
