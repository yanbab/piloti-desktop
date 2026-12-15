/**
 * Where App Market's software comes from: Flathub, Debian, and whatever is added
 * next (Snap, AppImage, Fedora...). App Market knows only this interface and
 * asks what a source can do (`can`, or an optional member), never which one it
 * is. Plain TypeScript: sources live in `core/packages/`, one file each, and
 * are registered in `core/packages/sources.ts`.
 */
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import type { Processes } from "@domicile-desktop/sdk/desktop/processes";
import type { FlatpakPermissionsState } from "@/core/system/flatpak-permissions";

/** What a source is handed: the shell's `piloti` and an app module's host both have it. */
export interface PackageHost {
  files: Files;
  processes: Pick<Processes, "run" | "spawn">;
}

/** A package, installed or available. `source` and `id` together are its identity. */
export interface PackageEntry {
  source: string;
  /** As the source names it: `org.gimp.GIMP`, `gimp`. */
  id: string;
  name: string;
  summary?: string;
  version?: string;
  installed: boolean;
  /** An application a user opens, or the rest: libraries, data, tools. */
  kind: "app" | "other";
  /** An icon name of the theme, or a picture's address. */
  icon?: string;
  iconUrl?: string;
  /** What to launch to open it, when that is not `id`. */
  launchId?: string;
  /** Cannot be removed (`essential`), or the desktop runs on it (`desktop`). */
  protection?: "essential" | "desktop";
  /** Remote or repository it comes from. */
  origin?: string;
  installation?: string;
  mainCategories?: string[];
  installsLastMonth?: number;
  addedAt?: number;
  updatedAt?: number;
}

export interface PackageUpdate {
  id: string;
  name: string;
  currentVersion?: string;
  version?: string;
  branch?: string;
}

/** One line of the info pane; `label` is an English string to translate. */
export interface PackageFact {
  label: string;
  value: string;
}

export interface PackageDetails {
  description?: string;
  homepage?: string;
  /** Its page in the source's catalog. */
  page?: { label: string; url: string };
  facts: PackageFact[];
}

export type PackageAction =
  | { kind: "install"; entry: PackageEntry }
  | { kind: "remove"; entry: PackageEntry; deleteData?: boolean }
  | { kind: "update"; id: string }
  /** `offline`: downloads now, installs when the computer next starts (`can.offlineUpdates`). */
  | { kind: "update-all"; offline?: boolean }
  /** Gives up the updates prepared for the next start. */
  | { kind: "cancel-offline" }
  /** Reads the catalog and the updates again. */
  | { kind: "refresh" }
  | { kind: "install-file"; path: string }
  /** Finishes what an interrupted installation left. */
  | { kind: "repair" };

export interface PackageChange {
  name: string;
  change: "install" | "upgrade" | "remove";
  from?: string;
  to?: string;
  size?: string;
}

/** What an action would do, found without doing it. */
export interface PackagePlan {
  changes: PackageChange[];
  /** The user must see it before it runs. */
  confirm: boolean;
  downloadSize?: string;
  /** Packages the system cannot do without: the action is refused. */
  essential: string[];
  /** Parts of the desktop itself it would remove. */
  desktop: string[];
  /** Why it cannot be done. */
  error?: string;
}

export interface PackageProgress {
  line: string;
  /** 0 to 100 for the whole action; `null`: unknown, keep the last one. */
  progress: number | null;
  stream?: "stdout" | "stderr";
  /** The screen line this is: a redraw of it replaces what was there. */
  row?: string;
  /** For the status line, when `line` is only for the log (`""`: no status). */
  status?: string;
  /** Whether it can still be canceled from here on. */
  cancelable?: boolean;
}

export interface PackageResult {
  ok: boolean;
  canceled?: boolean;
  error?: string;
}

export interface PackageRunOptions {
  onUpdate?: (update: PackageProgress) => void;
  signal?: AbortSignal;
}

export interface PackageAvailability {
  available: boolean;
  /** An installation was interrupted: nothing works until `repair`. */
  interrupted?: boolean;
  /** When it is not available: the package of another source that brings it. */
  install?: { source: string; id: string };
  /** Updates are prepared: they will be installed when the computer next starts. */
  offlinePending?: boolean;
}

export interface PackageSourceCapabilities {
  /** `remove` takes `deleteData`; the checkbox's English label. */
  deleteData?: string;
  /** File extensions `install-file` takes. */
  installFile?: string[];
  /** Libraries are listed too: the list has a filter. */
  libraries?: boolean;
  /** Link schemes that name one of its packages (`apt://gimp`). */
  links?: string[];
  /** `update-all` can wait for the next start, to be installed before the desktop runs. */
  offlineUpdates?: boolean;
}

export interface PackageRuntime {
  ref: string;
  name: string;
  description?: string;
  version?: string;
  size?: string;
  /** Installed apps that run on it. */
  apps: number;
}

/** A source whose whole catalog can be browsed, with categories and popularity. */
export interface PackageCatalog {
  /** The catalog as it is on this computer. */
  load(): Promise<void>;
  /** Downloads it when it is old or short. */
  sync(options?: { force?: boolean; signal?: AbortSignal }): Promise<{ updated: boolean }>;
  complete(): boolean;
  entries(): PackageEntry[];
}

export interface PackagePermissions {
  read(id: string): Promise<FlatpakPermissionsState>;
  set(id: string, key: keyof FlatpakPermissionsState, enabled: boolean): Promise<PackageResult>;
}

export interface PackageSource {
  readonly id: string;
  /** The product's name, as is: "Flatpak", "Debian". */
  readonly name: string;
  /** Its page and its updates' title, an English string to translate. */
  readonly title: string;
  readonly can: PackageSourceCapabilities;
  probe(): Promise<PackageAvailability>;
  listInstalled(): Promise<PackageEntry[]>;
  /** Rejects when it could not be known, which is not "up to date". */
  listUpdates(): Promise<PackageUpdate[]>;
  search(query: string, signal?: AbortSignal): Promise<PackageEntry[]>;
  details(entry: PackageEntry): Promise<PackageDetails>;
  plan(action: PackageAction): Promise<PackagePlan>;
  /** The command, for the log. */
  describe(action: PackageAction): string;
  run(action: PackageAction, options?: PackageRunOptions): Promise<PackageResult>;

  // What only some sources have.
  readonly catalog?: PackageCatalog;
  readonly permissions?: PackagePermissions;
  listRuntimes?(): Promise<PackageRuntime[]>;
  findByMimeType?(mimeType: string): Promise<PackageEntry[]>;
  /**
   * The AppStream ids of its applications and the package of each, keys as
   * `appIdKey` makes them: another source's app can also be installed from here.
   */
  appIds?(): Promise<ReadonlyMap<string, string>>;
}

/** A plan for an action that changes only what it names. */
export const SIMPLE_PLAN: PackagePlan = { changes: [], confirm: false, essential: [], desktop: [] };
