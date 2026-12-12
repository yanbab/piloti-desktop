import { normalizeVfsPath } from "@/core/files/vfs-paths";

export interface VfsClipboardState {
  mode: "cut" | "copy";
  paths: string[];
}

/** The session's clipboard, which every file manager shares. */
export interface FileClipboardBackend {
  read(): Promise<VfsClipboardState | null>;
  write(state: VfsClipboardState | null): Promise<void>;
}

const clipboardListeners = new Set<() => void>();
let sharedVfsClipboard: VfsClipboardState | null = null;
let backend: FileClipboardBackend | null = null;
// One at a time: a read never overtakes the copy before it.
let pending: Promise<unknown> = Promise.resolve();
let copies = 0;
let reading: Promise<VfsClipboardState | null> | null = null;

function clean(next: VfsClipboardState | null): VfsClipboardState | null {
  if (!next || next.paths.length === 0) return null;
  // `apps://…` and the like are no path.
  const paths = next.paths.map((p) => (p.includes("://") ? p : normalizeVfsPath(p)));
  return { mode: next.mode, paths: [...new Set(paths)] };
}

function hold(next: VfsClipboardState | null): void {
  if (JSON.stringify(next) === JSON.stringify(sharedVfsClipboard)) return;
  sharedVfsClipboard = next;
  for (const listener of [...clipboardListeners]) listener();
}

/** Applications and other entries that are no file stay in this window. */
const isShareable = (state: VfsClipboardState | null) =>
  !state || state.paths.every((path) => path.startsWith("/"));

/** Without one (the demo) the files copied are known to this page only. */
export function setFileClipboardBackend(next: FileClipboardBackend | null): void {
  backend = next;
}

export function getVfsClipboard(): VfsClipboardState | null {
  return sharedVfsClipboard
    ? { mode: sharedVfsClipboard.mode, paths: [...sharedVfsClipboard.paths] }
    : null;
}

export function setVfsClipboard(next: VfsClipboardState | null): void {
  const cleaned = clean(next);
  hold(cleaned);
  copies += 1;
  reading = null;
  const target = backend;
  if (!target || !isShareable(cleaned)) return;
  pending = pending
    .then(() => target.write(cleaned))
    .catch((error: unknown) => console.warn("[piloti] cannot copy files to the clipboard", error));
}

/** What another window or app may have copied since; the answer is `getVfsClipboard()` too. */
export function refreshVfsClipboard(): Promise<VfsClipboardState | null> {
  const source = backend;
  if (!source) return Promise.resolve(getVfsClipboard());
  if (reading) return reading;
  const before = copies;
  const read = pending.then(async () => {
    if (!isShareable(sharedVfsClipboard)) return;
    const found = clean(await source.read());
    // Something was copied here meanwhile.
    if (copies === before) hold(found);
  });
  pending = read.catch((error: unknown) =>
    console.warn("[piloti] cannot read the files on the clipboard", error),
  );
  const answer = pending.then(() => {
    if (reading === answer) reading = null;
    return getVfsClipboard();
  });
  reading = answer;
  return answer;
}

export function subscribeVfsClipboard(listener: () => void): () => void {
  clipboardListeners.add(listener);
  return () => {
    clipboardListeners.delete(listener);
  };
}
