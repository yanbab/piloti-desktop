import { describe, expect, test } from "bun:test";
import type { ClosedWindow } from "@/core/windows/closed-windows";
import { createLauncher, withNewWindow, type LaunchHost } from "@/core/windows/launcher";
import type { DesktopWindowInstance } from "@/core/windows/types";
import type { XdgDesktopEntry } from "xdg-desktop-entry";

const win = (over: Partial<DesktopWindowInstance>): DesktopWindowInstance => ({
  id: "shell:files-1",
  appId: "nautilus",
  title: "Folders",
  iconName: "folder",
  workspace: 1,
  position: { x: 100, y: 100 },
  size: { width: 520, height: 380 },
  minSize: { width: 300, height: 200 },
  minimized: false,
  maximized: false,
  zIndex: 1,
  ...over,
});

const entry = (over: Partial<XdgDesktopEntry>) =>
  ({ desktopId: "x.desktop", appId: "x", name: "X", exec: "", execArgv: [], terminal: false, ...over }) as XdgDesktopEntry;

/** A desktop that writes down what it was asked, in order. */
function desktop(over: Partial<LaunchHost> = {}, open: DesktopWindowInstance[] = []) {
  const asked: unknown[][] = [];
  const closed: ClosedWindow[] = [];
  let windows = open;
  let number = 0;
  const note = (name: string) => (...args: unknown[]) => void asked.push([name, ...args]);
  const host: LaunchHost = {
    windows: () => windows,
    settings: { activeWorkspace: 1, workspaceCount: 2, savedWindowBounds: {}, installedWebApps: [] },
    screen: { width: 1440, height: 900 },
    programs: [],
    runIn: () => "shell",
    compositor: true,
    systemServices: true,
    clearOverlays: () => undefined,
    notifyStart: note("start"),
    nextWindowNumber: () => ++number,
    nextZ: () => 50,
    goToWorkspace: note("workspace"),
    focusWindow: note("focus"),
    patchWindow: note("patch"),
    addWindow: (added, request) => {
      windows = withNewWindow([...windows], added, request);
      asked.push(["window", added.appId, added.payload]);
    },
    openTab: note("tab"),
    openWebWindow: note("web"),
    openWebApp: note("web-app"),
    expectTitle: note("title"),
    expectTabs: note("tabs"),
    openModule: async () => true,
    sendLink: note("link"),
    runProgram: note("run"),
    runEntry: note("entry"),
    takeClosedWindow: () => closed.pop(),
    ...over,
  };
  return { asked, closed, host, windows: () => windows, launcher: createLauncher(() => host) };
}

const settled = () => new Promise((done) => setTimeout(done, 0));

describe("opening an app", () => {
  test("a second request goes to the window the first one opened", () => {
    const { asked, launcher, windows } = desktop();
    launcher.launchApp("calculator");
    launcher.launchApp("calculator");
    expect(windows()).toHaveLength(1);
    expect(asked).toEqual([
      ["start", "calculator"],
      ["window", "calculator", undefined],
      ["focus", "shell:calculator-1"],
    ]);
  });

  test("two folders are two windows, the same one twice is not", () => {
    const { launcher, windows } = desktop();
    launcher.launchApp("nautilus", { payload: "/a" });
    launcher.launchApp("nautilus", { payload: "/b" });
    launcher.launchApp("nautilus", { payload: "/a" });
    expect(windows().map((w) => w.payload)).toEqual(["/a", "/b"]);
  });

  test("stays on the current workspace, wherever the app was last", () => {
    const { asked, launcher, host, windows } = desktop();
    host.settings = {
      ...host.settings,
      savedWindowBounds: {
        calculator: { position: { x: 10, y: 60 }, size: { width: 300, height: 400 }, workspace: 2 },
      } as unknown as LaunchHost["settings"]["savedWindowBounds"],
    };
    launcher.launchApp("calculator");
    expect(windows()[0].workspace).toBe(1);
    expect(asked).not.toContainEqual(["workspace", 2]);
  });

  test("a module that cannot start opens in the shell", async () => {
    for (const openModule of [async () => false, () => Promise.reject(new Error("gone"))]) {
      const { launcher, windows } = desktop({ runIn: () => "isolated", openModule });
      launcher.launchApp("nautilus", { payload: "/a" });
      expect(windows()).toEqual([]);
      await settled();
      expect(windows()).toMatchObject([{ appId: "nautilus", payload: "/a", isolated: false }]);
    }
  });

  test("a double click starts one module, or one program", async () => {
    const started: unknown[] = [];
    const modules = desktop({ runIn: () => "isolated", openModule: async (...args) => started.push(args) > 0 });
    modules.launcher.launchApp("nautilus", { payload: "/a" });
    modules.launcher.launchApp("nautilus", { payload: "/a" });
    modules.launcher.launchApp("nautilus", { payload: "/b" });
    await settled();
    expect(started).toEqual([["files", "/a"], ["files", "/b"]]);

    const programs = desktop();
    programs.launcher.launchApp("gimp");
    programs.launcher.launchApp("gimp");
    programs.launcher.launchApp("gimp", { forceNew: true });
    expect(programs.asked.filter(([what]) => what === "run")).toHaveLength(2);
  });

  test("App Market already open gets a link by message, not over what it shows", () => {
    const { asked, launcher } = desktop({}, [win({ id: "shell:applications-1", appId: "applications" })]);
    launcher.launchApp("applications", { payload: "apt://gimp" });
    expect(asked).toEqual([
      ["focus", "shell:applications-1"],
      ["link", { id: "shell:applications-1", isModule: false }, "applications", "apt://gimp"],
    ]);
  });

  test("an open app is given the payload of the request", () => {
    const { asked, launcher } = desktop({}, [win({ id: "shell:settings-1", appId: "settings", clientFrame: true })]);
    launcher.launchApp("settings", { payload: "sound" });
    expect(asked).toEqual([
      ["patch", "shell:settings-1", { payload: "sound", clientFrame: true }],
      ["focus", "shell:settings-1"],
    ]);
  });

  test("a program for kitty runs in our Terminal", () => {
    const { asked, launcher } = desktop({
      programs: [{ appId: "htop", desktopId: "htop.desktop", execArgv: ["kitty", "-e", "htop", "a b"] }],
    });
    launcher.launchApp("htop");
    expect(asked.map(([what]) => what)).not.toContain("run");
    expect(asked).toContainEqual(["window", "terminal", "exec:htop 'a b'"]);
  });

  test("asks the host afresh at each launch", () => {
    const first = desktop().host;
    const second = desktop();
    let host = first;
    const launcher = createLauncher(() => host);
    host = second.host;
    launcher.launchApp("calculator");
    expect(second.windows()).toHaveLength(1);
  });
});

describe("opening an address", () => {
  const url = "https://example.org/";

  test("a tab of the open Browser, else a window of ours", () => {
    const none = desktop();
    none.launcher.openWebUrl(url);
    expect(none.asked).toEqual([["start", "browser"], ["web", url, { browser: true }]]);

    const open = desktop({}, [win({ id: "browser:1", appId: "browser", browserWindowId: "1" })]);
    open.launcher.openWebUrl(url);
    expect(open.asked).toEqual([["start", "browser"], ["tab", "browser:1", url], ["focus", "browser:1"]]);
  });

  test("a web app opens on its own, under its name", () => {
    const { asked, launcher } = desktop();
    launcher.launchXdgApp(entry({ name: "Mail", execArgv: ["piloti-webapp", url] }));
    expect(asked).toContainEqual(["title", url, "Mail"]);
    expect(asked.at(-1)).toEqual(["web-app", url, url]);
  });

  test("what is not an address opens nothing", () => {
    const { asked, launcher } = desktop();
    launcher.openWebUrl("");
    expect(asked).toEqual([]);
  });
});

describe("opening an entry", () => {
  test("ours, a terminal program, then any other", () => {
    const { asked, launcher } = desktop();
    launcher.launchXdgApp(entry({ execArgv: ["piloti-calculator"] }));
    launcher.launchXdgApp(entry({ exec: "htop", execArgv: ["htop"], terminal: true }));
    const gimp = entry({ exec: "gimp", execArgv: ["gimp"] });
    launcher.launchXdgApp(gimp, "new-window");
    launcher.openFileWithXdgApp(gimp, "/a.png");
    expect(asked.filter(([what]) => what !== "start")).toEqual([
      ["window", "calculator", undefined],
      ["window", "terminal", "exec:htop"],
      ["entry", gimp, "new-window"],
      ["entry", gimp, undefined, ["/a.png"]],
    ]);
  });
});

describe("Reopen Closed Window", () => {
  test("brings back the last one, with the Browser's other tabs", () => {
    const { asked, closed, launcher } = desktop();
    closed.push({ appId: "nautilus", payload: "/a" }, { appId: "browser", browserUrl: "https://a.org/", otherTabs: ["https://b.org/"] });
    expect(launcher.reopenLastClosedWindow()).toBe(true);
    expect(asked).toEqual([
      ["tabs", ["https://b.org/"]],
      ["start", "browser"],
      ["web", "https://a.org/", { browser: true }],
    ]);
    expect(launcher.reopenLastClosedWindow()).toBe(true);
    expect(asked.at(-1)).toEqual(["window", "nautilus", "/a"]);
    expect(launcher.reopenLastClosedWindow()).toBe(false);
  });
});

test("a window is not added twice for one request", () => {
  const open = [win({ payload: "/a" })];
  const added = (payload?: string) => win({ id: "shell:files-2", payload });
  expect(withNewWindow(open, added("/a"), { payload: "/a" })).toBe(open);
  expect(withNewWindow(open, added("/b"), { payload: "/b" })).toHaveLength(2);
  expect(withNewWindow(open, added("/a"), { payload: "/a", forceNew: true })).toHaveLength(2);
});
