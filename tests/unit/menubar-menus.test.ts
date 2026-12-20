import { describe, expect, test } from "bun:test";
import type { AppMenuSection } from "@/core/data/catalog";
import { listMenuCommands, type MenuCommandActions, type MenuCommandsContext } from "@/core/menubar/all-commands";
import { announceSection, describeMenuSource, planMenuBar, withShortcutMenus } from "@/core/menubar/app-menus";
import { planEdit } from "@/core/menubar/edit-plan";
import { editMenuItems, windowMenuItems } from "@/core/menubar/shell-items";
import type { RemoteGlobalMenu, RemoteMenuEntry } from "@/core/xdg/xdg-app-menu";

const item = (id: string, label = id): RemoteMenuEntry => ({ kind: "item", id, label, enabled: true, activate: () => {} });
const line = (id: string): RemoteMenuEntry => ({ kind: "separator", id });
const exported = (over: Partial<RemoteGlobalMenu> = {}): RemoteGlobalMenu => ({
  source: "gtk-menus",
  sections: [],
  appActions: [],
  cleanup: () => {},
  ...over,
});
const sections = (...titles: string[]) => titles.map((title) => ({ title, items: [item(`${title}-1`)] }));
const titlesOf = (list: readonly { title: string }[]) => list.map((s) => s.title);

const FILE: AppMenuSection = { title: "File", items: [{ label: "New Window", actionId: "file:new", shortcut: "Ctrl+N" }] };
const EDIT: AppMenuSection = { title: "Edit", items: [{ label: "Select All", actionId: "edit:select-all" }] };

describe("menus made of shortcuts", () => {
  test("an app's own menus win", () => {
    const own = exported({ sections: sections("File") });
    expect(withShortcutMenus(own, ["firefox"], () => {})).toBe(own);
  });

  test("a known app without menus gets some, which type its shortcuts", () => {
    const typed: string[] = [];
    const own = exported({ source: "desktop-actions", appActions: [item("new")] });
    const menu = withShortcutMenus(own, ["firefox-esr.desktop"], (s) => typed.push(s))!;
    expect(menu.source).toBe("shortcuts");
    expect(menu.appActions).toEqual(own.appActions);
    const first = menu.sections[0].items[0];
    expect(first).toMatchObject({ kind: "item", id: "key-File-0", label: "New Tab", shortcut: "Ctrl+T" });
    if (first.kind === "item") void first.activate?.();
    expect(typed).toEqual(["Ctrl+T"]);
    expect(menu.sections[0].items[4]).toEqual({ kind: "separator", id: "key-File-4" });
  });

  test("an unknown app keeps what it has", () => {
    const own = exported();
    expect(withShortcutMenus(own, ["org.example.app"], () => {})).toBe(own);
    expect(withShortcutMenus(null, [undefined], () => {})).toBeNull();
  });
});

describe("planMenuBar", () => {
  test("a discovered menu is left as the app exports it", () => {
    const menu = exported({
      sections: sections("_File", "_Edit", "_Window", "_Help"),
      appActions: [line("a"), item("gact:app.about"), line("b"), item("prefs"), line("c")],
    });
    const plan = planMenuBar(menu, [FILE]);
    expect(plan.discovered).toBe(true);
    expect(titlesOf(plan.sections)).toEqual(["_File", "_Edit", "_Window", "_Help"]);
    expect(plan.shellEdit).toBe(false);
    // Only the separators at the ends go.
    expect(plan.appActions.map((e) => e.id)).toEqual(["gact:app.about", "b", "prefs"]);
  });

  test("of menus made of shortcuts, Help and Window join the shell's", () => {
    const menu = exported({ source: "shortcuts", sections: sections("File", "Édition", "Fenêtre", "Ayuda") });
    const plan = planMenuBar(menu, []);
    expect(plan).toMatchObject({ discovered: false, hasAppSections: true, appHasEdit: true, shellEdit: false });
    expect(titlesOf(plan.sections)).toEqual(["File", "Édition"]);
    expect(plan.helpSection?.title).toBe("Ayuda");
    expect(plan.helpItems.map((e) => e.id)).toEqual(["Ayuda-1"]);
    expect(plan.windowItems?.map((e) => e.id)).toEqual(["Fenêtre-1"]);
  });

  test("loose actions go to the app's menu, those about help to Help", () => {
    const plan = planMenuBar(exported({ appActions: [item("prefs"), item("gact:app.about")] }), []);
    expect(plan.hasAppSections).toBe(false);
    expect(plan.appActions.map((e) => e.id)).toEqual(["prefs"]);
    expect(plan.helpItems.map((e) => e.id)).toEqual(["gact:app.about"]);
  });

  test("the shell's Edit shows when neither the app nor the catalog has one", () => {
    expect(planMenuBar(null, [FILE]).shellEdit).toBe(true);
    expect(planMenuBar(null, [FILE, EDIT]).shellEdit).toBe(false);
    // The catalog's is not shown next to an app's own menus.
    expect(planMenuBar(exported({ source: "shortcuts", sections: sections("File") }), [EDIT]).shellEdit).toBe(true);
  });

  test("a section says it opens with its place in the app's menu", () => {
    const opened: number[] = [];
    const menu = exported({ sections: sections("File", "Help"), aboutToShowSection: (i) => void opened.push(i) });
    announceSection(menu, menu.sections[1]);
    announceSection(menu, undefined);
    announceSection(null, menu.sections[0]);
    expect(opened).toEqual([1]);
  });
});

test("the debug line names the window and where its menus come from", () => {
  expect(describeMenuSource(undefined, null, false)).toBe("Desktop · piloti");
  expect(describeMenuSource({ waylandAppId: "w1" }, null, true)).toBe("Wayland · generic");
  expect(describeMenuSource({ waylandAppId: "w1" }, exported({ busName: ":1.4" }), true)).toBe("Wayland · gtk-menus (:1.4)");
  expect(describeMenuSource({ browserUrl: "https://example.org" }, null, false)).toBe("Web view · piloti");
  expect(describeMenuSource({}, null, false)).toBe("Shell · piloti");
});

describe("planEdit", () => {
  const page = { native: false, desktop: false, module: false };

  test("a native window gets the keys shown in the menu", () => {
    const keys = editMenuItems().flatMap((i) => (i ? [planEdit(i.action, { ...page, native: true })] : []));
    expect(keys.map((plan) => plan.kind === "keys" && plan.shortcut)).toEqual([
      "Ctrl+Z", "Ctrl+Shift+Z", "Ctrl+X", "Ctrl+C", "Ctrl+V", "Ctrl+A",
    ]);
  });

  test("on the desktop it is about files", () => {
    const desktop = { ...page, desktop: true };
    expect(planEdit("copy", desktop)).toEqual({ kind: "desktop-files", command: "copy" });
    expect(planEdit("undo", desktop)).toEqual({ kind: "file-history", command: "undo" });
    expect(planEdit("selectAll", desktop)).toEqual({ kind: "select-all" });
  });

  test("a module runs it on its page, the shell on its own", () => {
    expect(planEdit("paste", { ...page, module: true })).toEqual({ kind: "module", command: "paste" });
    expect(planEdit("paste", page)).toEqual({ kind: "page", command: "paste" });
    expect(planEdit("selectAll", { ...page, module: true })).toEqual({ kind: "select-all" });
  });
});

test("Maximize becomes Restore", () => {
  const label = (maximized?: boolean) => windowMenuItems({ maximized }).find((i) => i?.action === "maximize")?.label;
  expect(label()).toBe("Maximize");
  expect(label(true)).toBe("Restore");
});

describe("listMenuCommands", () => {
  function list(over: Partial<MenuCommandsContext> = {}) {
    const asked: unknown[][] = [];
    const note = (name: string) => (...args: unknown[]) => void asked.push([name, ...args]);
    const actions: MenuCommandActions = {
      appAction: note("app"), edit: note("edit"), window: note("window"), about: note("about"), aboutApp: note("aboutApp"),
      launch: note("launch"), reload: note("reload"), lock: note("lock"), power: note("power"),
    };
    const app = over.app ?? { name: "Texts", shortName: "Texts", menus: [FILE] };
    const remoteMenu = over.remoteMenu ?? null;
    const commands = listMenuCommands(
      { app, remoteMenu, plan: planMenuBar(remoteMenu, app.menus), menuState: {}, compositor: false, ...over },
      actions,
    );
    const of = (menu: string) => commands.filter((c) => c.path[0] === menu).map((c) => c.label);
    const run = (label: string) => commands.find((c) => c.label === label)!.run();
    return { commands, of, run, asked };
  }

  test("the catalog's entries follow the state the app publishes", () => {
    const View: AppMenuSection = {
      title: "View",
      items: [
        { label: "Full Screen", actionId: "shell:fullscreen" },
        { label: "Sidebar", actionId: "view:sidebar" },
        { label: "Hidden", actionId: "view:hidden" },
      ],
    };
    const { commands, of } = list({
      app: { name: "A", shortName: "A", menus: [View] },
      compositor: true,
      menuState: { "view:sidebar": { checked: true, disabled: true }, "view:hidden": { hidden: true } },
    });
    expect(of("View")).toEqual(["Sidebar"]);
    expect(commands[0]).toMatchObject({ id: "app:view:sidebar", checked: true, disabled: true });
  });

  test("Window's entries need a window", () => {
    expect(list().of("Window")).toEqual([]);
    const { of, run, asked } = list({ window: { maximized: true } });
    expect(of("Window")).toEqual([
      "Minimize", "Restore", "Fullscreen", "Left Side", "Right Side", "Always on Top", "Always on Visible Workspace", "Close",
    ]);
    run("Left Side");
    expect(asked).toEqual([["window", "tile-left"]]);
  });

  test("Edit's entries are listed once", () => {
    expect(list().of("Edit")).toEqual(["Undo", "Redo", "Cut", "Copy", "Paste", "Select All"]);
    const withEdit = list({ app: { name: "A", shortName: "A", menus: [EDIT] } });
    expect(withEdit.of("Edit")).toEqual(["Select All", "Undo", "Redo", "Cut", "Copy", "Paste"]);
    const own = exported({ sections: sections("_File", "_Edit") });
    expect(list({ remoteMenu: own }).of("Edit")).toEqual(["Edit-1"]);
    // Discovered without an Edit menu: the shell adds none.
    expect(list({ remoteMenu: exported({ sections: sections("File") }) }).of("Edit")).toEqual([]);
  });

  test("the shell's own entries are always there", () => {
    const { of, run, asked } = list({ remoteMenu: exported({ sections: sections("File") }) });
    expect(of("Piloti")).toEqual([
      "About", "Settings", "App Market", "Lock the Screen", "Suspend…", "Restart…", "Turn Off…", "Log Out…",
    ]);
    expect(of("Help")).toEqual(["About Texts"]);
    run("App Market");
    run("Turn Off…");
    run("About Texts");
    expect(asked).toEqual([["launch", "applications"], ["power", "poweroff"], ["aboutApp"]]);
  });
});
