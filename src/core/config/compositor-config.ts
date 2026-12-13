/**
 * Changes to the compositor's config (`~/.config/piloti/domicile.json`). Several
 * panes each own a part of it (keymaps, display scales, extensions): a change
 * is made on the file as it is, one at a time, and never on a file that could
 * not be read, which would drop the other parts.
 */
import { must, readHostText } from "@/core/files/host-result";
import { DEFAULT_COMPOSITOR_CONFIG, USER_COMPOSITOR_CONFIG } from "@/core/keyboard/keymaps";
import type { Piloti } from "@/core/ports/piloti";

type Files = Pick<Piloti["files"], "readText" | "write" | "createDir">;

let turn: Promise<unknown> = Promise.resolve();

/** The user's config, else the packaged one it is seeded from. Rejects if one is there but unreadable. */
export const readCompositorConfig = async (files: Pick<Files, "readText">): Promise<string> =>
  (await readHostText(files, USER_COMPOSITOR_CONFIG)) ??
  (await readHostText(files, DEFAULT_COMPOSITOR_CONFIG)) ??
  "{}";

/** Writes what `change` makes of the config. Rejects, the file untouched, if it is unreadable or not a JSON object. */
export function updateCompositorConfig(files: Files, change: (config: string) => string): Promise<void> {
  const run = turn.then(async () => {
    const before = await readCompositorConfig(files);
    const root: unknown = JSON.parse(before);
    if (!root || typeof root !== "object" || Array.isArray(root)) {
      throw new Error(`${USER_COMPOSITOR_CONFIG}: not a JSON object`);
    }
    const next = change(before);
    await files.createDir(USER_COMPOSITOR_CONFIG.slice(0, USER_COMPOSITOR_CONFIG.lastIndexOf("/"))).catch(() => undefined);
    await must(files.write(USER_COMPOSITOR_CONFIG, next), USER_COMPOSITOR_CONFIG);
  });
  turn = run.catch(() => undefined);
  return run;
}

/** The config with `extensions` changed, everything else kept. */
export function withExtensions(config: string, change: (extensions: unknown) => object): string {
  const root = JSON.parse(config) as Record<string, unknown>;
  return `${JSON.stringify({ ...root, extensions: change(root.extensions) }, null, 2)}\n`;
}
