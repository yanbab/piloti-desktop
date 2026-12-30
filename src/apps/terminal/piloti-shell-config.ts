/**
 * Piloti Shell's own files, in `~/.config/piloti-shell/`:
 * - `piloti-shell.ini`: `[alias]` (name=command), `[env]`
 *   (what `export` set) and `[startup]` (`about=true`
 *   prints `about` when a session starts);
 * - `piloti-shell-history.ini`: `[history]`, the commands typed, oldest first.
 */
import { type IniRecord, parseIniText, serializeIniText } from "@/core/config/ini";
import type { Vfs } from "@/core/ports/vfs";
import type { ComputerInfo } from "@/platform/shared/system-info";

export const SHELL_CONFIG = "~/.config/piloti-shell/piloti-shell.ini";
export const SHELL_HISTORY = "~/.config/piloti-shell/piloti-shell-history.ini";
export const HISTORY_LIMIT = 500;

export const DEFAULT_ALIASES: Readonly<Record<string, string>> = {
  l: "ls -a",
  la: "ls -a",
  ll: "ls -la",
  less: "cat",
  more: "cat",
};

export interface ShellConfig {
  aliases: Map<string, string>;
  env: Map<string, string>;
  aboutAtStart: boolean;
}

/** The defaults, where there is no file or it has no `[alias]` section. */
export function parseShellConfig(text: string | null): ShellConfig {
  const ini = text ? parseIniText(text) : {};
  const aliases = new Map(Object.entries(ini.alias ?? {}));
  if (!ini.alias) for (const [name, value] of Object.entries(DEFAULT_ALIASES)) aliases.set(name, value);
  return { aliases, env: new Map(Object.entries(ini.env ?? {})), aboutAtStart: /^(true|yes|1|on)$/i.test(ini.startup?.about ?? "") };
}

/** The file's text with `entries` as one section; the rest of the file is kept. */
function withSection(text: string | null, section: string, entries: ReadonlyMap<string, string>): string {
  const ini: IniRecord = text ? parseIniText(text) : { startup: { about: "false" } };
  ini[section] = Object.fromEntries([...entries].sort(([a], [b]) => a.localeCompare(b)));
  return serializeIniText(ini);
}

export const withAliases = (text: string | null, aliases: ReadonlyMap<string, string>) =>
  withSection(text, "alias", aliases);
export const withEnv = (text: string | null, env: ReadonlyMap<string, string>) => withSection(text, "env", env);

export function parseHistory(text: string | null): string[] {
  const entries = Object.entries((text ? parseIniText(text) : {}).history ?? {});
  return entries
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, line]) => line)
    .filter(Boolean)
    .slice(-HISTORY_LIMIT);
}

/** The `[times]` section, by position: when each command was typed (ISO), absent for older ones. */
export function parseHistoryTimes(text: string | null): (number | undefined)[] {
  const ini = text ? parseIniText(text) : {};
  return Object.entries(ini.history ?? {})
    .filter(([, line]) => line)
    .sort(([a], [b]) => Number(a) - Number(b))
    .slice(-HISTORY_LIMIT)
    .map(([key]) => {
      const ms = Date.parse(ini.times?.[key] ?? "");
      return Number.isNaN(ms) ? undefined : ms;
    });
}

export function serializeHistory(history: readonly string[], times: readonly (number | undefined)[] = []): string {
  const kept = history.slice(-HISTORY_LIMIT);
  const offset = history.length - kept.length;
  const stamps = kept.flatMap((_line, i) => {
    const ms = times[i + offset];
    return ms === undefined ? [] : [[String(i + 1), new Date(ms).toISOString()] as const];
  });
  return serializeIniText({
    history: Object.fromEntries(kept.map((line, i) => [String(i + 1), line])),
    ...(stamps.length ? { times: Object.fromEntries(stamps) } : {}),
  });
}

async function writeFile(vfs: Vfs, path: string, text: string) {
  await vfs.createDir(path.slice(0, path.lastIndexOf("/"))).catch(() => undefined);
  await vfs.write(path, text);
}

export const readShellConfig = async (vfs: Vfs, path: string) => vfs.readText(path).catch(() => null);

export async function saveAliases(vfs: Vfs, path: string, aliases: ReadonlyMap<string, string>) {
  await writeFile(vfs, path, withAliases(await readShellConfig(vfs, path), aliases));
}

export async function saveEnv(vfs: Vfs, path: string, env: ReadonlyMap<string, string>) {
  await writeFile(vfs, path, withEnv(await readShellConfig(vfs, path), env));
}

export const saveHistory = (vfs: Vfs, path: string, history: readonly string[], times: readonly (number | undefined)[] = []) =>
  writeFile(vfs, path, serializeHistory(history, times));

/** `about`: the About Computer window's facts, neofetch style. */
export function formatAbout(info: ComputerInfo, version: string): string {
  const rows: [string, string][] = [
    ["OS", info.osName],
    ["Host", info.modelSubtitle],
    ["Kernel", info.kernel ?? "-"],
    ["CPU", info.processor],
    ["GPU", info.graphics],
    ["Memory", info.memory],
    ["Shell", `Piloti Desktop ${version}`],
  ];
  const width = Math.max(...rows.map(([key]) => key.length));
  const logo = ["   ▄▄▄▄   ", "  █▀  ▀█  ", " █  ▄▄  █ ", " █  ██  █ ", "  █▄▄▄▀   ", "          ", "          "];
  const title = `${info.computerName}`;
  return [
    `${logo[0]} \x1b[1m${title}\x1b[0m`,
    `${logo[1]} ${"─".repeat(title.length)}`,
    ...rows.map(([key, value], i) => `${logo[i + 2] ?? " ".repeat(10)} \x1b[1m${key.padEnd(width)}\x1b[0m  ${value}`),
  ].join("\n");
}
