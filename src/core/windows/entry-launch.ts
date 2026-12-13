/** What opening a `.desktop` entry means: a web app, one of ours, a terminal program, or the program itself. */
import { entryCommand } from "@/core/apps/entry-command";
import { commandInTerminal, shellLine } from "@/core/windows/command-line";
import { BUILTIN_BY_COMMAND } from "@/core/windows/launch-plan";
import type { XdgDesktopEntry } from "xdg-desktop-entry";

export type EntryLaunch =
  | { kind: "web-app"; url: string; title: string }
  | { kind: "builtin"; appId: string; forceCsd?: boolean }
  /** Run in the shell's Terminal, as this command line. */
  | { kind: "terminal"; command: string }
  | { kind: "program" };

/** A program that wants a terminal, as the line to run in ours. */
function terminalCommand(entry: XdgDesktopEntry, actionId?: string, files?: string[]): string | null {
  const cmd = entryCommand(entry, actionId, files);
  const inner = cmd && commandInTerminal(cmd.argv);
  return inner && inner.length > 0 ? shellLine(inner) : null;
}

export function planEntryLaunch(
  entry: XdgDesktopEntry,
  options: { systemServices: boolean; actionId?: string },
): EntryLaunch {
  const program = entry.execArgv[0];
  if (program === "piloti-webapp" && entry.execArgv[1]) {
    return { kind: "web-app", url: entry.execArgv[1], title: entry.name };
  }
  if (program && BUILTIN_BY_COMMAND[program]) return { kind: "builtin", appId: BUILTIN_BY_COMMAND[program] };
  if (!options.systemServices) {
    // The demo has no system settings to run: it opens its own.
    const ids = `${entry.desktopId} ${entry.appId}`.toLowerCase();
    if (ids.includes("settings") || ids.includes("controlcenter")) {
      return { kind: "builtin", appId: "settings", forceCsd: true };
    }
  }
  if (entry.terminal || (program === "kitty" && entry.execArgv[1] === "-e")) {
    const command = terminalCommand(entry, options.actionId);
    if (command) return { kind: "terminal", command };
  }
  return { kind: "program" };
}

/** The same for a file opened with the entry: only terminal programs differ. */
export function planFileLaunch(entry: XdgDesktopEntry, path: string): EntryLaunch {
  const command = entry.terminal ? terminalCommand(entry, undefined, [path]) : null;
  return command ? { kind: "terminal", command } : { kind: "program" };
}
