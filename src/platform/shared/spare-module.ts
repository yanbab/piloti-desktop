/**
 * A Folders window started in advance: its process runs and its code is
 * loaded, and it waits for what to open (`takeOpenFile` in
 * `app-module-host.ts`). The shell leaves it out of its windows until it is
 * claimed; the engine holds its page meanwhile.
 *
 * It says it waits in its URL (`SPARE_REQUEST` as its document), so a shell
 * that was reloaded knows one left by the shell before.
 */
import { moduleDocument, moduleInstance, resolveAppModuleByUrl, SPARE_REQUEST } from "@/core/data/app-modules";
import { devlog } from "@/core/devlog/devlog";
import { moduleState, onModuleState, sendToModule } from "@/platform/shared/module-ipc";
import type { Piloti } from "@/platform/shared/piloti";

export const SPARE_APP = "files";

interface Page {
  id: string;
  url: string;
}

/** Started, not listed yet: the next new window of the app is it. */
let expectedUntil = 0;
/** The window waiting, by its browser id. */
let spare: string | null = null;
/** Windows of the app that are the user's. */
const shown = new Set<string>();
/** What a claimed window is to open, until it has taken it. */
const claims = new Map<string, string>();
let pages: readonly Page[] = [];
const listeners = new Set<() => void>();
let version = 0;

const changed = () => {
  version += 1;
  listeners.forEach((l) => l());
};

export const spareVersion = () => version;

export function onSpareChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** One is there, or on its way. */
export const hasSpare = () => spare !== null || Date.now() < expectedUntil;

/** How long a started window has to be listed. */
const ARRIVAL_MS = 15_000;

export function expectSpare(): void {
  expectedUntil = Date.now() + ARRIVAL_MS;
}

/** The windows without the one that waits. The same list gives the same answer. */
export function withoutSpare<T extends Page>(windows: readonly T[]): readonly T[] {
  pages = windows;
  const listed = new Set(windows.map((w) => w.id));
  if (spare !== null && !listed.has(spare)) spare = null;
  for (const id of shown) if (!listed.has(id)) shown.delete(id);
  for (const id of claims.keys()) if (!listed.has(id)) claims.delete(id);
  const visible = windows.filter((w) => {
    if (w.id === spare) return false;
    if (shown.has(w.id) || resolveAppModuleByUrl(w.url)?.id !== SPARE_APP) return true;
    if (spare === null && Date.now() < expectedUntil) {
      spare = w.id;
      expectedUntil = 0;
      return false;
    }
    // Left by the shell before this one: see `leftSpares`.
    if (moduleDocument(w.url) === SPARE_REQUEST) return false;
    shown.add(w.id);
    return true;
  });
  return visible.length === windows.length ? windows : visible;
}

/** Waiting windows this shell did not start: their code may be older than its own. */
export const leftSpares = (windows: readonly Page[]): string[] =>
  windows
    .filter(
      (w) =>
        w.id !== spare &&
        !shown.has(w.id) &&
        resolveAppModuleByUrl(w.url)?.id === SPARE_APP &&
        moduleDocument(w.url) === SPARE_REQUEST,
    )
    .map((w) => w.id);

/** How long a window that was told what to open has to take it. */
const TAKE_MS = 700;
/** Past it, its page is dead (killed for its memory): another one is opened. */
const GIVE_UP_MS = 2000;

/**
 * Tells the claimed window what to open, once it listens; again if it did not
 * hear. `lost` is called if it never takes it.
 */
function deliver(piloti: Pick<Piloti, "processes">, id: string, lost: () => void): void {
  const claimedAt = Date.now();
  let told = 0;
  const step = () => {
    const path = claims.get(id);
    const instance = moduleInstance(pages.find((p) => p.id === id)?.url);
    const state = instance ? moduleState(instance) : undefined;
    // Gone, or it has taken it.
    const taken = path === undefined || (told > 0 && state && !state.waiting);
    const dead = !taken && Date.now() - claimedAt > (state ? GIVE_UP_MS : ARRIVAL_MS);
    if (taken || dead) {
      claims.delete(id);
      clearInterval(timer);
      stop();
      if (dead) lost();
      return;
    }
    if (!instance || !state?.waiting || Date.now() - told < TAKE_MS) return;
    told = Date.now();
    sendToModule(piloti, { to: instance, type: "open", path });
  };
  const timer = setInterval(step, 100);
  const stop = onModuleState(step);
  step();
}

/**
 * Gives the waiting window to the user, to open `path`; false if there is
 * none. One that turns out dead is closed, and `again` opens another.
 */
export function claimSpare(
  piloti: Pick<Piloti, "processes" | "browser">,
  appId: string,
  path: string,
  again: () => void,
): boolean {
  if (appId !== SPARE_APP || spare === null) return false;
  const id = spare;
  spare = null;
  shown.add(id);
  claims.set(id, path);
  devlog("module", "info", `window ${id} was ready in advance`);
  deliver(piloti, id, () => {
    devlog("module", "warn", `window ${id} no longer answers: another one opens`);
    piloti.browser.close(id);
    again();
  });
  changed();
  return true;
}
