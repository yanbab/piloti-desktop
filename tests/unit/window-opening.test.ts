import { describe, expect, test } from "bun:test";
import { clientRequestChange } from "@/core/windows/client-requests";
import { closedWindow, reopenOptions } from "@/core/windows/closed-windows";
import { commandInTerminal, shellLine } from "@/core/windows/command-line";
import { placeNewWindow, type NewWindow } from "@/core/windows/place-window";

const open: NewWindow = {
  screen: { width: 1440, height: 900 },
  size: { width: 600, height: 400 },
  siblings: [],
  limits: {},
  workspaces: { active: 2, count: 3 },
};

describe("a new window", () => {
  test("opens in the middle of the current workspace", () => {
    expect(placeNewWindow(open)).toMatchObject({
      position: { x: 420, y: 235 },
      size: { width: 600, height: 400 },
      workspace: 2,
      maximized: false,
      minimized: false,
      tiled: null,
    });
  });

  test("goes back where its app was, on the current workspace, or after the app's last window", () => {
    const remembered = { position: { x: 50, y: 60 }, size: { width: 700, height: 500 }, workspace: 3, maximized: true };
    expect(placeNewWindow({ ...open, remembered })).toMatchObject({ ...remembered, workspace: 2 });
    expect(placeNewWindow({ ...open, remembered, siblings: [{ x: 100, y: 100 }] }).position).toEqual({ x: 124, y: 124 });
  });

  test("a saved session wins, on a workspace that still exists", () => {
    const restored = { x: 10, y: 20, width: 640, height: 480, workspace: 9, fullscreen: true, pinned: true };
    expect(placeNewWindow({ ...open, restored, remembered: { workspace: 1 } })).toMatchObject({
      position: { x: 10, y: 20 },
      size: { width: 640, height: 480 },
      workspace: 3,
      fullscreen: true,
      pinned: true,
    });
  });

  test("a dialog opens over the middle of its window, never larger than allowed", () => {
    const parent = { position: { x: 100, y: 100 }, size: { width: 800, height: 600 } };
    expect(placeNewWindow({ ...open, parent }).position).toEqual({ x: 200, y: 200 });
    expect(placeNewWindow({ ...open, limits: { maxWidth: 500 } }).size.width).toBe(500);
  });
});

describe("what a program asks of its window", () => {
  const raise = () => 7;
  test("maximize, fullscreen and minimize", () => {
    expect(clientRequestChange("maximize", {}, raise)).toEqual({ maximized: true, fullscreen: false, minimized: false, zIndex: 7 });
    expect(clientRequestChange("fullscreen", {}, raise)).toEqual({ fullscreen: true, minimized: false, zIndex: 7 });
    expect(clientRequestChange("minimize", {}, raise)).toEqual({ minimized: true });
  });
  test("leaving a fullscreen it is not in changes nothing", () => {
    expect(clientRequestChange("unfullscreen", { fullscreen: false }, raise)).toBeNull();
    expect(clientRequestChange("unfullscreen", { fullscreen: true }, raise)).toEqual({ fullscreen: false, zIndex: 7 });
  });
});

describe("reopening a closed window", () => {
  test("the Browser gets its page back", () => {
    const closed = closedWindow({ appId: "browser", browserUrl: "https://example.org/" })!;
    expect(reopenOptions(closed)).toEqual({ forceNew: true, payload: "https://example.org/" });
  });
  test("a document app gets its document, another program's window is not kept", () => {
    expect(reopenOptions(closedWindow({ appId: "texts", payload: "/a.txt" })!)).toEqual({ forceNew: true, payload: "/a.txt" });
    expect(reopenOptions(closedWindow({ appId: "monitor" })!)).toEqual({ forceNew: true });
    expect(closedWindow({ appId: "gedit", waylandAppId: "1" })).toBeNull();
  });
});

describe("commands run in Terminal", () => {
  test("are quoted when they need it", () => {
    expect(shellLine(["ls", "-l", "/tmp/a b", "it's"])).toBe("ls -l '/tmp/a b' 'it'\\''s'");
    expect(commandInTerminal(["kitty", "-e", "htop"])).toEqual(["htop"]);
    expect(commandInTerminal(["vim", "a"])).toEqual(["vim", "a"]);
  });
});
