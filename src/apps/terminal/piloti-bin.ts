/**
 * Commands as files, where the OS has no programs of its own (the browser
 * demo): `/usr/bin/ls` is a piloti-shell script that `ls` runs, so it can be
 * read, copied and edited like any file. A file runs only if its first line is
 * `#!/usr/bin/env piloti-shell`; with none (or no `eval`), the built-in answers.
 * On Linux, `/usr/bin` holds real programs: this is never used there.
 */
import { baseName, type Vfs } from "@/core/ports/vfs";
import { parseFlags } from "@/apps/terminal/piloti-commands";
import type { ProgramRunner } from "@/apps/terminal/piloti-repl";
import { canEval } from "@/apps/terminal/piloti-repl";
import { formatTable } from "@/apps/terminal/piloti-table";

export const BIN_DIR = "/usr/bin";

/** They change the shell itself: never files. */
export const SHELL_BUILTINS: ReadonlySet<string> = new Set(["cd", "alias", "unalias", "export", "unset"]);

export const isShellScript = (text: string) => /^#![ \t]*\/usr\/bin\/env[ \t]+piloti-shell[ \t]*(\r?\n|$)/.test(text);

type Command = (...args: unknown[]) => unknown;
type RunScript = (source: string, name: string, args: unknown[]) => Promise<unknown>;

export interface BinOptions {
  vfs: () => Vfs;
  resolve: (path: string) => string;
  run: RunScript;
}

/** What a command script has in reach besides the shell's own names. */
export function scriptLocals({
  builtin,
  vfs,
  resolve,
  columns,
  icons,
  image,
}: {
  builtin: Record<string, unknown>;
  vfs: Vfs;
  resolve: (path: string) => string;
  columns?: () => number;
  /** The Nerd Font symbols are loaded: file icons will show. */
  icons?: () => boolean;
  /** A picture file as sixel text, `columns` wide at most. */
  image?: (path: string, columns?: number) => Promise<string>;
}) {
  return {
    builtin,
    vfs,
    resolve: (path: unknown) => resolve(String(path)),
    /** `getopt(args, "al")`: `{ flags, rest }`; an unknown flag throws. */
    getopt: (args: unknown[], letters: string) => {
      try {
        return parseFlags("", args.map(String), letters);
      } catch (error) {
        throw new Error((error as Error).message.replace(/^: /, ""));
      }
    },
    /** An array of objects as text, `paint(text, row, key)` coloring cells. */
    table: (rows: Record<string, unknown>[], paint?: (text: string, row: number, key: string) => string) =>
      rows.length ? formatTable(rows, { columns: columns?.(), maxCell: Number.MAX_SAFE_INTEGER, paint }) : "",
    /** Text in an SGR color, e.g. `ansi("01;34", name)`. */
    ansi: (code: unknown, text: unknown) => (code ? `\x1b[${code}m${text}\x1b[0m` : String(text)),
    /** `true` when Nerd Font icons can be drawn (`ls` shows them); else print plain names. */
    icons: () => icons?.() ?? false,
    /** `sixel("pic.png", 40)`: the picture as sixel text (the terminal draws it), 40 columns wide at most. */
    sixel: (path: unknown, columns?: unknown) => {
      if (!image) throw new Error("this terminal cannot show pictures");
      return image(String(path), typeof columns === "number" ? columns : undefined);
    },
  };
}

export function createBinCommands({ vfs, resolve, run }: BinOptions) {
  /** The script a name or path runs, or `null`. */
  const script = async (name: string): Promise<string | null> => {
    if (!canEval()) return null;
    if (!name.includes("/") && !/^[\w.+-]+$/.test(name)) return null;
    const path = name.includes("/") ? resolve(name) : `${BIN_DIR}/${name}`;
    if ((await vfs().stat(path))?.kind !== "file") return null;
    const text = await vfs().readText(path);
    return text !== null && isShellScript(text) ? text : null;
  };

  return {
    script,
    /** The built-ins, each run from its file in `/usr/bin` when there is one. */
    wrap<T extends Record<string, unknown>>(commands: T): T {
      const wrapped: Record<string, unknown> = { ...commands };
      for (const [name, builtin] of Object.entries(commands)) {
        if (SHELL_BUILTINS.has(name) || typeof builtin !== "function") continue;
        wrapped[name] = async (...args: unknown[]) => {
          const text = await script(name);
          return text === null ? (builtin as Command)(...args) : run(text, name, args);
        };
      }
      return wrapped as T;
    },
    /** The other files of `/usr/bin`, and scripts by path. */
    programs: {
      has: async (name) => (await script(name)) !== null,
      run: async ([name = "", ...args]) => {
        const text = await script(name);
        if (text === null) throw new Error(`${name}: command not found`);
        return run(text, baseName(name), args);
      },
    } satisfies ProgramRunner,
    /** The names in `/usr/bin`, for completion. */
    names: async () => ((await vfs().list(BIN_DIR)) ?? []).filter((e) => e.kind === "file").map((e) => e.name),
  };
}
