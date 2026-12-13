/** Starts one of our apps as a Domicile app module (see docs/ARCHITECTURE.md). */
import { MODULE_MOVES_DIR, MODULE_MOVES_FILE, type ModuleMove, APP_MODULES, SPARE_REQUEST } from "@/core/data/app-modules";
import { hostFiles } from "@/core/files/host-files";
import { must, warnIfFailed } from "@/core/files/host-result";
import type { Piloti } from "@/platform/shared/piloti";
import { claimSpare, expectSpare, hasSpare, SPARE_APP } from "@/platform/shared/spare-module";

/** Leaves `path` where the module's window looks for what to open. */
export async function sendToAppModule(piloti: Piloti, appId: string, path: string): Promise<void> {
  const files = hostFiles(piloti);
  await files.createDir(".cache/piloti");
  await must(files.write(`.cache/piloti/${appId}-open`, path), `${appId}-open`);
}

/** How long a starting window has to take its file: past it, it never will. */
const TAKE_TIMEOUT_MS = 8000;
const TAKE_POLL_MS = 100;

/** Per app: the opening under way, and when the last window was started. */
const openings = new Map<string, { turn: Promise<unknown>; startedAt: number }>();

/** Waits until the window started last has taken its file (it empties the request). */
async function requestTaken(piloti: Piloti, appId: string, startedAt: number): Promise<void> {
  const files = hostFiles(piloti);
  while (Date.now() - startedAt < TAKE_TIMEOUT_MS) {
    const left = await files.readText(`.cache/piloti/${appId}-open`).then(
      (res) => res.match({ Ok: (text) => text, Err: () => "" }),
      () => "",
    );
    if (!left.trim()) return;
    await new Promise((resolve) => setTimeout(resolve, TAKE_POLL_MS));
  }
}

/** Entries seen on disk: a package may add one later, none goes away. */
const installed = new Set<string>();

async function moduleInstalled(piloti: Piloti, entry: string): Promise<boolean> {
  if (installed.has(entry)) return true;
  const found = await hostFiles(piloti).stat(entry).then(
    (res) => res.match({ Ok: () => true, Err: () => false }),
    () => false,
  );
  if (found) installed.add(entry);
  return found;
}

/**
 * Opens the app in its own window, with `path` as the file to open. False when
 * its module isn't installed (a shell run from a checkout).
 */
export async function openAppModule(piloti: Piloti, appId: string, path?: string): Promise<boolean> {
  const mod = APP_MODULES.find((m) => m.id === appId);
  if (!mod) return false;
  const wait = path === SPARE_REQUEST;
  const claim = () => !wait && claimSpare(piloti, mod.id, path ?? "", () => void openAppModule(piloti, appId, path));
  if (claim()) return true;
  const entry = `${mod.dir}/${mod.id}.js`;
  if (!(await moduleInstalled(piloti, entry))) return false;
  // Modules take no arguments yet: the file to open is left where they look.
  // There is one place per app, so openings take turns: the next file would
  // replace one its window has not read yet.
  const opening = openings.get(mod.id) ?? { turn: Promise.resolve(), startedAt: 0 };
  openings.set(mod.id, opening);
  const turn = opening.turn.then(async () => {
    if (opening.startedAt) await requestTaken(piloti, mod.id, opening.startedAt);
    // One may have come while this opening waited for its turn.
    if (claim() || (wait && hasSpare())) return;
    if (wait) expectSpare();
    await sendToAppModule(piloti, mod.id, path ?? "");
    opening.startedAt = Date.now();
    piloti.processes.launch(["domicile", "open", "--app", entry]);
  });
  opening.turn = turn.catch(() => undefined);
  await turn;
  return true;
}

/** Starts a window that waits for the next opening of its app (`spare-module.ts`). */
export const startSpareModule = (piloti: Piloti): Promise<boolean> =>
  hasSpare() ? Promise.resolve(true) : openAppModule(piloti, SPARE_APP, SPARE_REQUEST);

let moves: ModuleMove[] = [];

/** Tells module windows a file was renamed or moved. */
export async function tellModulesMoved(piloti: Piloti, from: string, to: string): Promise<void> {
  const seq = Math.max(Date.now(), (moves[moves.length - 1]?.seq ?? 0) + 1);
  // Several moves can land before a module reads: keep the last ones.
  moves = [...moves.slice(-49), { seq, from, to }];
  const files = hostFiles(piloti);
  await files.createDir(MODULE_MOVES_DIR);
  await warnIfFailed(files.write(MODULE_MOVES_FILE, JSON.stringify(moves)), "open windows not told of a move");
}
