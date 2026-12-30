import { describe, expect, test } from "bun:test";
import {
  formatAbout,
  parseHistory,
  parseHistoryTimes,
  parseShellConfig, withEnv,
  serializeHistory,
  withAliases,
  HISTORY_LIMIT,
} from "@/apps/terminal/piloti-shell-config";
import { createShellCommands } from "@/apps/terminal/piloti-commands";

describe("piloti shell config", () => {
  test("defaults apply until the file has an [alias] section", () => {
    const config = parseShellConfig(null);
    expect(config.aliases.get("ll")).toBe("ls -la");
    expect(config.aliases.get("l")).toBe("ls -a");
    expect(config.aboutAtStart).toBe(false);
    const own = parseShellConfig("[alias]\ngs=git status\n[startup]\nabout=true\n");
    expect([...own.aliases]).toEqual([["gs", "git status"]]);
    expect(own.aboutAtStart).toBe(true);
  });

  test("saving aliases keeps the other sections", () => {
    const text = withAliases("[startup]\nabout=true\n", new Map([["b", "ls"], ["a", "cat"]]));
    expect(text).toBe("[startup]\nabout=true\n\n[alias]\na=cat\nb=ls\n");
    expect(parseShellConfig(text).aliases.size).toBe(2);
  });

  test("alias and unalias report the set to save", () => {
    const seen: string[][] = [];
    const shell = createShellCommands({ vfs: () => ({}) as never, onAliases: (a) => seen.push([...a.keys()]) });
    shell.setAliases(new Map([["x", "ls"]]));
    shell.commands.alias("y=cat");
    shell.commands.unalias("x");
    expect(seen).toEqual([["x", "y"], ["y"]]);
  });

  test("history round-trips, in order, capped", () => {
    const lines = Array.from({ length: HISTORY_LIMIT + 5 }, (_, i) => `cmd ${i}`);
    const back = parseHistory(serializeHistory(lines));
    expect(back).toHaveLength(HISTORY_LIMIT);
    expect(back.at(-1)).toBe(`cmd ${HISTORY_LIMIT + 4}`);
    expect(parseHistory(serializeHistory(["a=b", "c"]))).toEqual(["a=b", "c"]);
  });

  test("about prints the computer's facts", () => {
    const out = formatAbout(
      { computerName: "box", modelSubtitle: "X · x86_64", processor: "CPU", graphics: "GPU", memory: "8 GiB", osName: "Debian", kernel: "6.1" },
      "1.2.3",
    );
    expect(out).toContain("box");
    expect(out).toContain("Debian");
    expect(out).toContain("Piloti Desktop 1.2.3");
  });
});

describe("exported variables", () => {
  test("are read from [env] and written beside the aliases", () => {
    const text = withEnv("[alias]\nll=ls -la\n", new Map([["EDITOR", "vim"]]));
    expect(parseShellConfig(text).env.get("EDITOR")).toBe("vim");
    expect(parseShellConfig(text).aliases.get("ll")).toBe("ls -la");
  });
});

describe("history times", () => {
  test("are saved next to the commands and read back", () => {
    const text = serializeHistory(["a", "b"], [Date.parse("2026-12-30T19:12:03.000Z"), undefined]);
    expect(parseHistory(text)).toEqual(["a", "b"]);
    expect(parseHistoryTimes(text)).toEqual([Date.parse("2026-12-30T19:12:03.000Z"), undefined]);
    expect(parseHistoryTimes(serializeHistory(["a"]))).toEqual([undefined]);
  });
});
