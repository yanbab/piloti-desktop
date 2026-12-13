import { describe, expect, test } from "bun:test";
import type { LauncherHost, LauncherSection, LauncherWindow } from "@/core/launcher/items";
import { buildLauncherSections, type LauncherInput, type LauncherMatches } from "@/core/launcher/sections";
import { VFS_HOME } from "@/core/state/vfs-home";
import type { XdgDesktopEntry } from "xdg-desktop-entry";

/** A desktop that notes what it is asked. */
function recordingHost() {
  const calls: unknown[][] = [];
  const host = new Proxy({} as LauncherHost, {
    get: (_target, name) => (...args: unknown[]) => void calls.push([name, ...args]),
  });
  return { host, calls };
}

const app = (over: Partial<XdgDesktopEntry>): XdgDesktopEntry =>
  ({ desktopId: "gimp", name: "GIMP", exec: "gimp", keywords: [], ...over }) as XdgDesktopEntry;
const win = (over: Partial<LauncherWindow>): LauncherWindow => ({
  id: "w1",
  appId: "gimp",
  title: "Drawing",
  minimized: false,
  ...over,
});

const NO_MATCHES: LauncherMatches = { folders: [], file: null, program: null, recentFiles: [], files: null, pages: [] };

function build(over: Omit<Partial<LauncherInput>, "matches"> & { matches?: Partial<LauncherMatches> } = {}) {
  const { host, calls } = recordingHost();
  const sections = buildLauncherSections(
    {
      query: "",
      searches: () => true,
      settings: { doNotDisturb: false, installedWebApps: [], muted: false, nightLight: false, themeMode: "light" },
      installedApps: [],
      userFolders: [],
      pluginCommands: [],
      layouts: [],
      recentLaunches: [],
      windows: [],
      mruWindows: over.windows ?? [],
      focusedWindowId: null,
      iconUrl: (name) => `icon:${name}`,
      compositor: true,
      ...over,
      matches: { ...NO_MATCHES, ...over.matches },
    },
    host,
  );
  const item = (value: string) => {
    const found = sections.flatMap((s) => s.items).find((i) => i.value === value);
    if (!found) throw new Error(`no ${value}`);
    return found;
  };
  /** What choosing it asks of the desktop. */
  const run = (value: string) => {
    calls.length = 0;
    item(value).run();
    return calls;
  };
  return { sections, item, run };
}

const headings = (sections: LauncherSection[]) => sections.map((s) => s.heading);
const values = (sections: LauncherSection[], heading: string) =>
  sections.find((s) => s.heading === heading)?.items.map((i) => i.value) ?? [];

describe("nothing typed", () => {
  test("every app by name, no action nor panel", () => {
    const { sections } = build({ installedApps: [app({}), app({ desktopId: "aaa", name: "Aaa" })] });
    expect(headings(sections)).toEqual(["Apps"]);
    const labels = sections[0]!.items.map((i) => i.label);
    expect(labels[0]).toBe("Aaa");
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
  });

  test("the windows, the last used first, then what was launched and is not open", () => {
    const windows = [win({}), win({ id: "w2", appId: "browser", title: "Page", browserUrl: "https://example.org/", browserWindowId: "b" })];
    const { sections, run } = build({
      installedApps: [app({}), app({ desktopId: "inkscape", name: "Inkscape" })],
      settings: {
        doNotDisturb: false,
        installedWebApps: [{ id: "ex", url: "https://example.org", title: "Example" }] as never,
        muted: false,
        nightLight: false,
        themeMode: "light",
      },
      windows,
      mruWindows: [windows[1]!, { ...windows[0]!, minimized: true }],
      focusedWindowId: "w2",
      recentLaunches: ["app:gimp", "web:ex", "app:gone", "app:inkscape"],
    });
    expect(sections[0]!.heading).toBe("Recent");
    expect(sections[0]!.items.map((i) => [i.value, i.hint])).toEqual([
      ["win:w2", "Focused"],
      ["win:w1", "Minimized"],
      ["recent:app:inkscape", "Recent"],
    ]);
    // Launched again from "Recent", it is remembered as the same app.
    expect(sections[0]!.items[2]!.launchKey).toBe("app:inkscape");
    expect(run("win:w1")).toEqual([["focusWindow", "w1"]]);
  });

  test("at most four launched lately and four files", () => {
    const names = ["a1", "a2", "a3", "a4", "a5"];
    const { sections } = build({
      installedApps: names.map((name) => app({ desktopId: name, name })),
      recentLaunches: names.map((name) => `app:${name}`),
      matches: { recentFiles: names.map((name) => ({ path: `${VFS_HOME}/${name}`, name, kind: "file" })) },
    });
    expect(values(sections, "Recent")).toHaveLength(4);
    expect(values(sections, "Recent Files")).toHaveLength(4);
  });
});

describe("apps", () => {
  test("ours, hidden from the installed ones; web apps apart", () => {
    const { sections } = build({
      installedApps: [
        app({}),
        app({ desktopId: "piloti-webapp-x", name: "X" }),
        app({ desktopId: "y", name: "Y", exec: "piloti-webapp https://y.org" }),
      ],
    });
    const apps = values(sections, "Apps");
    expect(apps).toContain("app:gimp");
    expect(apps).not.toContain("app:piloti-webapp-x");
    expect(apps).not.toContain("app:y");
  });

  test("an app of several windows opens another one", () => {
    const { run } = build();
    expect(run("builtin:terminal")).toEqual([["launchApp", "terminal", { forceNew: true }]]);
    expect(run("builtin:calculator")).toEqual([["launchApp", "calculator", undefined]]);
  });

  test("found by keyword, after a match of the name", () => {
    const { sections } = build({
      query: "draw",
      searches: () => false,
      installedApps: [app({ keywords: ["draw"] }), app({ desktopId: "draw", name: "Draw" })],
    });
    expect(values(sections, "Apps").slice(0, 2)).toEqual(["app:draw", "app:gimp"]);
  });
});

describe("what is typed", () => {
  test("a calculation comes first; its result is copied plain", () => {
    const { sections, run } = build({ query: "1200 * 2" });
    expect(sections[0]!.heading).toBe("Calculator");
    const [copy, open] = sections[0]!.items;
    expect(run(copy!.value)).toEqual([["copyText", "2400"]]);
    expect(run(open!.value)).toEqual([["launchApp", "calculator"]]);
    expect(headings(sections)).not.toContain("Web Search");
  });

  test("an address opens, and is not searched for", () => {
    const { sections } = build({ query: "example.org" });
    expect(sections[0]!.heading).toBe("Open URL");
    expect(headings(sections)).not.toContain("Web Search");
  });

  test("words end with a web search", () => {
    const { sections, run } = build({ query: "blue whale" });
    expect(headings(sections).at(-1)).toBe("Web Search");
    const [[name, url]] = run("web-search") as [[string, string]];
    expect(name).toBe("openWebUrl");
    expect(url).toContain("blue");
  });

  test("a path opens its folder, a file or a command", () => {
    const { sections, run } = build({
      query: "~/Doc",
      matches: {
        folders: [{ key: "d", title: "Documents", detail: "~/Documents", completion: "~/Documents/", icon: "folder", target: { kind: "path", path: "/h/Documents" } }],
        file: { path: "/h/Doc", appLabel: "Texts" },
        program: "ls -l",
      },
    });
    expect(headings(sections).slice(0, 3)).toEqual(["Go to Folder", "Open File", "Run Command"]);
    expect(sections[0]!.items[0]!.label).toBe("~/Documents");
    expect(run("path:d")).toEqual([["openPath", "/h/Documents", "directory"]]);
    expect(run("file:/h/Doc")).toEqual([["openPath", "/h/Doc", "file"]]);
    expect(run("terminal:ls -l")).toEqual([["launchApp", "terminal", { payload: "exec:ls -l", forceNew: true }]]);
    expect(headings(sections)).not.toContain("Web Search");
  });

  test("a source switched off in Settings is left out", () => {
    const off = build({ query: "wallpaper", searches: () => false });
    expect(headings(off.sections)).toEqual(["Apps"]);
    const on = build({ query: "wallpaper" });
    expect(headings(on.sections)).toEqual(["Apps", "Settings", "Actions", "Web Search"]);
    expect(on.run("settings:wallpaper")).toEqual([["launchApp", "settings", { payload: "wallpaper" }]]);
  });

  test("files found on disk: for these words only, once, under their folder", () => {
    const hit = (name: string) => ({ path: `${VFS_HOME}/Notes/${name}`, name, kind: "file" as const });
    const matches = {
      recentFiles: [hit("plan.txt")],
      files: { query: "plan", names: [hit("plan.txt"), hit("plan-b.txt")], contents: [hit("todo.txt")] },
    };
    const { sections, item } = build({ query: "plan", matches });
    expect(values(sections, "Recent Files")).toEqual([`recent-file:${VFS_HOME}/Notes/plan.txt`]);
    expect(values(sections, "Files")).toEqual([`found:${VFS_HOME}/Notes/plan-b.txt`]);
    expect(item(`found:${VFS_HOME}/Notes/plan-b.txt`).hint).toBe("~/Notes");
    expect(values(sections, "File Contents")).toEqual([`found:${VFS_HOME}/Notes/todo.txt`]);
    expect(headings(build({ query: "plans", matches }).sections)).not.toContain("Files");
  });
});

describe("actions", () => {
  test("those on a window need a focused one", () => {
    expect(values(build({ query: "focused window" }).sections, "Actions")).toEqual([]);
    const { sections, run } = build({ query: "focused window", windows: [win({})], focusedWindowId: "w1" });
    expect(values(sections, "Actions")).toContain("act:close");
    expect(run("act:tile-left")).toEqual([["tileWindow", "w1", "left"]]);
    expect(run("act:close")).toEqual([["closeWindow", "w1"]]);
  });

  test("a switch says and does the opposite of the setting", () => {
    const { item, run } = build({ query: "appearance" });
    expect(item("act:appearance").label).toBe("Switch to Dark Appearance");
    expect(run("act:appearance")).toEqual([["updateSettings", { themeMode: "dark" }]]);
    expect(build({ query: "mute" }).run("act:mute")).toEqual([["updateSettings", { muted: true }]]);
  });

  test("a layout is saved under the name typed, without the minimized windows, and restored", () => {
    const windows = [win({}), win({ id: "w2", minimized: true })];
    const saved = { appId: "gimp", payload: undefined, browserUrl: undefined, title: "Drawing" };
    const named = build({ query: "Save Work", windows });
    expect(named.item("act:save-snapshot").label).toBe("Save Workspace Layout “Work”");
    expect(named.run("act:save-snapshot")).toEqual([["saveLayout", "Work", [saved]]]);

    const layouts = [{ id: "1", name: "Desk", windows: [{ appId: "gimp" }, { appId: "browser", browserUrl: "https://a.org", title: "A" }] }];
    const unnamed = build({ query: "layout", windows, layouts });
    expect(unnamed.run("act:save-snapshot")).toEqual([["saveLayout", "Layout 2", [saved]]]);
    expect(unnamed.run("act:restore-snapshot:1")).toEqual([
      ["launchApp", "gimp", { payload: undefined, forceNew: true }],
      ["openWebUrl", "https://a.org", { asApp: true, title: "A" }],
    ]);
  });
});
