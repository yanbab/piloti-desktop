import { describe, expect, test } from "bun:test";
import { createTerminalScreen } from "@/core/util/terminal-screen";

describe("createTerminalScreen", () => {
  test("a redrawn line stays one line", () => {
    const screen = createTerminalScreen(80, 12);
    expect(screen.write("Installing 10%\r")).toEqual([{ row: 0, text: "Installing 10%" }]);
    expect(screen.write("Installing 50%\r")).toEqual([{ row: 0, text: "Installing 50%" }]);
  });
  test("moving up rewrites the line above, even across chunks", () => {
    const screen = createTerminalScreen(80, 12);
    screen.write("one\ntwo\n");
    screen.write("\x1b[2");
    expect(screen.write("A\x1b[2Kfirst")).toEqual([{ row: 0, text: "first" }]);
  });
  test("drops colours and wraps at the width", () => {
    const screen = createTerminalScreen(4, 12);
    expect(screen.write("\x1b[1mabcdef\x1b[0m").map((l) => l.text)).toEqual(["abcd", "ef"]);
  });
  test("answers where the cursor is, so flatpak redraws its table", () => {
    const replies: string[] = [];
    const screen = createTerminalScreen(80, 12, (text) => replies.push(text));
    screen.write("one\ntwo\nab\x1b[6n");
    expect(replies).toEqual(["\x1b[3;3R"]);
    expect(screen.write("\x1b[2;1Hdone")).toEqual([{ row: 1, text: "done" }]);
  });
});
