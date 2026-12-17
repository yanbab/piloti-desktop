/**
 * App Market's sources in the demo: the interface of the real ones over made-up
 * commands. What is installed stays in the demo's state file.
 */
import { DPKG_PACKAGES, DEBIAN_REPOSITORY } from "./demo-packages";
import { describeFlatpakAction, flathubCatalog, flatpakDetails, flatpakEntry } from "@/core/packages/flatpak";
import { fetchFlathubHomepage, guessAppsByMimeType } from "@/core/packages/flathub-catalog";
import { aptAdminLabel } from "@/core/apt/apt-privilege";
import { DESKTOP_PACKAGES, rankHits } from "@/core/packages/apt-parse";
import { helperArgs } from "@/core/packages/debian";
import { COLLECTION_APPS } from "@/core/data/app-store-collections";
import {
  SIMPLE_PLAN,
  type PackageAction,
  type PackageEntry,
  type PackageHost,
  type PackageProgress,
  type PackageResult,
  type PackageRunOptions,
  type PackageSource,
  type PackageUpdate,
} from "@/core/ports/package-source";
import { readVfsStateJson, VFS_STATE_PATHS, writeVfsStateJson } from "@/core/state/vfs-state";
import { _ } from "@/core/util/i18n";

interface DemoState {
  fakeInstalledAppIds?: string[];
  debianInstalled?: string[];
  debianRemoved?: string[];
  updated?: string[];
  /** Debian's updates are prepared for the next restart. */
  offlinePending?: boolean;
}

const readState = (): DemoState => readVfsStateJson<DemoState>(VFS_STATE_PATHS.appStoreMeta) ?? {};
const patchState = (patch: DemoState) =>
  writeVfsStateJson(VFS_STATE_PATHS.appStoreMeta, { ...readState(), ...patch });

type Step = [delayMs: number, update: PackageProgress];

/** Plays `steps`, stopping when asked unless a step says it is too late. */
async function play(steps: readonly Step[], { onUpdate, signal }: PackageRunOptions = {}): Promise<PackageResult> {
  let cancelable = true;
  for (const [delay, update] of steps) {
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, delay);
      signal?.addEventListener("abort", () => cancelable && (window.clearTimeout(timer), resolve()), { once: true });
    });
    if (signal?.aborted && cancelable) return { ok: false, canceled: true };
    cancelable = update.cancelable ?? cancelable;
    onUpdate?.(update);
  }
  return { ok: true };
}

const say = (line: string, progress: number | null, more: Partial<PackageProgress> = {}): PackageProgress => ({
  line,
  progress,
  ...more,
});

const targetName = (action: PackageAction) =>
  "entry" in action ? action.entry.id : "id" in action ? action.id : "path" in action ? action.path.split("/").pop()! : "";

const FLATPAK_UPDATES: PackageUpdate[] = [
  { id: "io.bassi.Amberol", name: "Amberol", currentVersion: "2025.2", version: "2026.1", branch: "stable" },
  { id: "org.gnome.Calculator", name: "Calculator", currentVersion: "50.0", version: "50.1", branch: "stable" },
];

function flatpakSteps(action: PackageAction): Step[] {
  const name = targetName(action);
  switch (action.kind) {
    case "install":
    case "install-file":
      return [
        [250, say(`Looking for matches…`, 10)],
        [300, say(`Installing 1/2…`, 35)],
        [350, say(`Installing 2/2… ${name}`, 68)],
        [300, say(`Deploying ${name}`, 95)],
        [180, say(`Installation complete.`, 100)],
      ];
    case "remove":
      return [
        [250, say(`Uninstalling 1/1 ${name}…`, 45)],
        [250, say(`Pruning unused exports…`, 85)],
        [150, say(`Uninstall complete.`, 100)],
      ];
    default:
      return [
        [250, say(`Updating…`, 25)],
        [320, say(`Updating… 75%`, 75)],
        [180, say(`Update complete.`, 100)],
      ];
  }
}

export function createDemoFlatpak(host: PackageHost): PackageSource {
  const catalog = flathubCatalog(host);
  const ids = () =>
    readState()
      .fakeInstalledAppIds?.filter((id) => id.startsWith("flatpak:"))
      .map((id) => id.slice("flatpak:".length)) ?? ["org.gnome.Calculator", "io.bassi.Amberol"];
  const setIds = (next: string[]) => patchState({ fakeInstalledAppIds: next.map((id) => `flatpak:${id}`) });
  const known = (id: string): PackageEntry => {
    const own = COLLECTION_APPS.find((app) => app.appId === id);
    return (
      catalog.entries().find((entry) => entry.id === id) ??
      flatpakEntry({ appId: id, name: own?.name ?? id, description: own?.description, iconUrl: own?.iconUrl, origin: "flathub", installed: true })
    );
  };

  return {
    id: "flatpak",
    name: "Flatpak",
    title: "Applications",
    can: { links: ["appstream", "flatpak"], deleteData: "Remove application data", installFile: ["flatpak", "flatpakref"] },
    catalog,
    probe: async () => ({ available: true }),
    async listInstalled() {
      await catalog.load();
      return ids().map((id) => ({ ...known(id), installed: true }));
    },
    async listUpdates() {
      const installed = new Set(ids());
      const done = new Set(readState().updated);
      return FLATPAK_UPDATES.filter((u) => installed.has(u.id) && !done.has(u.id));
    },
    async search(query) {
      const q = query.trim().toLowerCase();
      return catalog.entries().filter((e) => `${e.name} ${e.id} ${e.summary ?? ""}`.toLowerCase().includes(q));
    },
    details: async (entry) => flatpakDetails(entry, { homepage: await fetchFlathubHomepage({}, entry.id) }),
    listRuntimes: async () => [
      { ref: "org.freedesktop.Platform/x86_64/24.08", name: "Freedesktop Platform", description: "Runtime platform for applications", version: "24.08", size: "612 MB", apps: 2 },
      { ref: "org.gnome.Platform/x86_64/47", name: "GNOME Application Platform", description: "Shared libraries for GNOME apps", version: "47", size: "1.1 GB", apps: 1 },
      { ref: "org.freedesktop.Platform.GL.default/x86_64/24.08", name: "Mesa", description: "Mesa OpenGL drivers", version: "24.08", size: "448 MB", apps: 0 },
    ],
    findByMimeType: async (mimeType) => guessAppsByMimeType(mimeType).map(flatpakEntry),
    plan: async (action) => {
      if (action.kind === "install") {
        return {
          ...SIMPLE_PLAN,
          confirm: true,
          downloadSize: "648 MB",
          changes: [
            { name: action.entry.id, change: "install" as const, to: "stable", size: "36.2 MB" },
            { name: "org.gnome.Platform", change: "install" as const, to: "47", size: "612 MB" },
          ],
        };
      }
      return { ...SIMPLE_PLAN, confirm: action.kind === "install-file" };
    },
    describe: describeFlatpakAction,
    async run(action, options) {
      const result = await play(flatpakSteps(action), options);
      if (!result.ok) return result;
      if (action.kind === "install") setIds([...new Set([...ids(), action.entry.id])]);
      if (action.kind === "remove") setIds(ids().filter((id) => id !== action.entry.id));
      if (action.kind === "update") patchState({ updated: [...(readState().updated ?? []), action.id] });
      if (action.kind === "update-all") patchState({ updated: FLATPAK_UPDATES.map((u) => u.id) });
      return result;
    },
  };
}

const DEBIAN_UPDATES: PackageUpdate[] = [
  { id: "dbus", name: "dbus", currentVersion: "1.16.6-1", version: "1.16.6-2" },
  { id: "ghostscript", name: "ghostscript", currentVersion: "10.08.0~dfsg-2", version: "10.08.1~dfsg-1" },
  { id: "libgcrypt20", name: "libgcrypt20", currentVersion: "1.12.4-2", version: "1.12.5-2" },
  { id: "systemd", name: "systemd", currentVersion: "263~rc2-1", version: "263~rc3-1" },
];

export function createDemoDebian(): PackageSource {
  const installed = (): PackageEntry[] => {
    const { debianInstalled = [], debianRemoved = [] } = readState();
    const added = DEBIAN_REPOSITORY.filter((p) => debianInstalled.includes(p.id)).map((p) => ({ ...p, installed: true }));
    return [...DPKG_PACKAGES, ...added].filter((p) => !debianRemoved.includes(p.id));
  };
  const updates = () => {
    const done = new Set(readState().updated);
    const here = new Set(installed().map((p) => p.id));
    return DEBIAN_UPDATES.filter((u) => here.has(u.id) && !done.has(u.id));
  };
  /** Who goes with it, as apt would say. */
  const removedWith = (id: string) => (id === "domicile" ? ["domicile", "piloti-desktop"] : [id]);

  return {
    id: "debian",
    name: "Debian",
    title: "System Packages",
    can: { links: ["apt"], deleteData: "Remove configuration files", installFile: ["deb"], libraries: true, offlineUpdates: true },
    probe: async () => ({ available: true, offlinePending: Boolean(readState().offlinePending) }),
    listInstalled: async () => installed(),
    listUpdates: async () => updates(),
    // What Debian's AppStream catalog says of the demo's packages.
    appIds: async () =>
      new Map([
        ["org.gimp.gimp", "gimp"],
        ["org.videolan.vlc", "vlc"],
        ["org.inkscape.inkscape", "inkscape"],
        ["org.mozilla.firefox", "firefox-esr"],
        ["org.geeqie.geeqie", "geeqie"],
      ]),
    async search(query) {
      const q = query.trim().toLowerCase();
      const here = new Map(installed().map((p) => [p.id, p]));
      const all = [...DEBIAN_REPOSITORY, ...DPKG_PACKAGES].filter((p) =>
        `${p.id} ${p.name} ${p.summary ?? ""}`.toLowerCase().includes(q),
      );
      return rankHits(all, q).map((p) => here.get(p.id) ?? { ...p, installed: false });
    },
    details: async (entry) => ({
      description: entry.summary,
      homepage: `https://packages.debian.org/${encodeURIComponent(entry.id)}`,
      facts: [
        { label: "Section", value: entry.kind === "app" ? "utils" : "libs" },
        { label: "Architecture", value: "amd64" },
        { label: "Size", value: "4.2 MB" },
        { label: "Maintainer", value: "Debian Developers" },
      ],
    }),
    async plan(action) {
      const plan = { ...SIMPLE_PLAN, confirm: true };
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      switch (action.kind) {
        case "install":
          return {
            ...plan,
            downloadSize: "35.4 MB",
            changes: [
              { name: action.entry.id, change: "install" as const, to: action.entry.version },
              { name: `${action.entry.id}-data`, change: "install" as const, to: action.entry.version },
              { name: "libgegl-common", change: "install" as const, to: "1:0.4.72-3" },
            ],
          };
        case "remove": {
          const names = removedWith(action.entry.id);
          return {
            ...plan,
            changes: names.map((name) => ({
              name,
              change: "remove" as const,
              from: DPKG_PACKAGES.find((p) => p.id === name)?.version ?? action.entry.version,
            })),
            essential: action.entry.protection === "essential" ? [action.entry.id] : [],
            desktop: names.filter((name) => DESKTOP_PACKAGES.has(name)),
          };
        }
        case "update":
        case "update-all":
          return {
            ...plan,
            downloadSize: "18.1 MB",
            changes: updates()
              .filter((u) => action.kind === "update-all" || u.id === action.id)
              .map((u) => ({ name: u.id, change: "upgrade" as const, from: u.currentVersion, to: u.version })),
          };
        case "install-file":
          return { ...plan, changes: [{ name: targetName(action), change: "install" as const }] };
        default:
          return SIMPLE_PLAN;
      }
    },
    describe: (action) => {
      const args = helperArgs(action);
      return args ? `pkexec piloti-packages ${args.join(" ")}` : aptAdminLabel("update");
    },
    async run(action, options) {
      if (action.kind === "refresh") {
        return play([[220, say("Reading package lists…", 50)], [200, say("All packages are up to date.", 100)]], options);
      }
      if (action.kind === "cancel-offline") {
        patchState({ offlinePending: false });
        return { ok: true };
      }
      const name = targetName(action) || "dbus";
      // "Broken" in the name: to see a failure.
      if (/broken/.test(name)) {
        await play([[300, say(`Reading package lists…`, 10)]], options);
        return { ok: false, error: _("Some packages this needs cannot be installed.") };
      }
      const removing = action.kind === "remove";
      const result = await play(
        [
          [250, say("Reading package lists…", 5)],
          ...(removing
            ? []
            : ([
                [350, say(`Retrieving file 1 of 3 (${name})`, 20, { row: "download" })],
                [350, say(`Retrieving file 3 of 3 (${name})`, 48, { row: "download" })],
              ] satisfies Step[])),
          [300, say(removing ? `Removing ${name} (amd64)` : `Unpacking ${name} (amd64)`, 60, { row: "configure", cancelable: false })],
          [500, say(`${removing ? "Removed" : "Configuring"} ${name} (amd64)`, 85, { row: "configure" })],
          [300, say("Running dpkg", 100, { row: "configure" })],
        ],
        options,
      );
      if (!result.ok) return result;
      const state = readState();
      const without = (list: string[] | undefined, gone: readonly string[]) => (list ?? []).filter((id) => !gone.includes(id));
      if (action.kind === "install") {
        patchState({
          debianInstalled: [...without(state.debianInstalled, [name]), name],
          debianRemoved: without(state.debianRemoved, [name]),
        });
      }
      if (action.kind === "remove") {
        const gone = removedWith(name);
        patchState({
          debianInstalled: without(state.debianInstalled, gone),
          debianRemoved: [...without(state.debianRemoved, gone), ...gone],
        });
      }
      if (action.kind === "update") patchState({ updated: [...(state.updated ?? []), action.id] });
      if (action.kind === "update-all" && action.offline) patchState({ offlinePending: true });
      else if (action.kind === "update-all") patchState({ updated: [...(state.updated ?? []), ...DEBIAN_UPDATES.map((u) => u.id)] });
      return result;
    },
  };
}
