import { describe, expect, test } from "bun:test";
import {
  buildRemoteMenuFromBrowserAppMenu,
  buildSectionsFromGtkMenus,
  discoverRemoteGlobalMenu,
  extractDbusMenuShortcutsFromLayout,
  formatActionTitle,
  formatDbusMenuShortcut,
  formatGtkAccel,
  groupGtkMenus,
  parseDbusIntrospectXml,
  parseGtkActionsDescribeAll,
  parseGtkMenusStartResponse,
  parseRegistrarMenus,
  parseX11WindowMenuProps,
  splitHelpActions,
  stripGtkMnemonic,
} from "@/core/xdg/xdg-app-menu";
import { Err, Ok } from "@cprussin/option-result";
import type { Piloti } from "@/core/ports/piloti";

describe("xdg-app-menu D-Bus parsers", () => {
  test("strips GTK mnemonics and formats GTK accelerator strings", () => {
    expect(stripGtkMnemonic("_File")).toBe("File");
    expect(stripGtkMnemonic("Save __As...")).toBe("Save _As...");

    expect(formatGtkAccel("<Primary>n")).toBe("Ctrl+N");
    expect(formatGtkAccel("<Control><Shift>t")).toBe("Ctrl+Shift+T");
    expect(formatGtkAccel("<Alt>bracketleft")).toBe("Alt+[");
  });

  test("parses D-Bus Introspect XML interfaces and child nodes", () => {
    const parsed = parseDbusIntrospectXml(`
      <node name="/org/gnome/Example">
        <interface name="org.freedesktop.DBus.Properties"/>
        <interface name="org.gtk.Actions"/>
        <interface name="org.gtk.Menus"/>
        <node name="menus"/>
        <node name="window"/>
      </node>
    `);

    expect(parsed.interfaces).toEqual([
      "org.freedesktop.DBus.Properties",
      "org.gtk.Actions",
      "org.gtk.Menus",
    ]);
    expect(parsed.childNodes).toEqual(["menus", "window"]);
  });

  test("parses org.gtk.Actions.DescribeAll and org.gtk.Menus.Start into Global Menu sections", () => {
    const actions = parseGtkActionsDescribeAll({
      "new-window": [true, "", []],
      "show-hidden": [true, "", [{ value: true }]],
      disabled: [false, "", []],
    });
    const prefixed = new Map(
      Array.from(actions.entries()).map(([k, v]) => [`app.${k}`, v])
    );

    const groups = parseGtkMenusStartResponse([
      [
        0,
        0,
        [
          { label: { value: "_File" }, ":submenu": { value: [1, 0] } },
          { label: { value: "_View" }, ":submenu": { value: [2, 0] } },
        ],
      ],
      [
        1,
        0,
        [
          {
            label: { value: "_New Window" },
            action: { value: "app.new-window" },
            accel: { value: "<Primary>n" },
          },
          { ":section": { value: [1, 1] } },
        ],
      ],
      [
        1,
        1,
        [
          {
            label: { value: "Unavailable" },
            action: { value: "app.disabled" },
          },
        ],
      ],
      [
        2,
        0,
        [
          {
            label: { value: "Show _Hidden Files" },
            action: { value: "app.show-hidden" },
          },
        ],
      ],
    ]);

    const triggered: string[] = [];
    const built = buildSectionsFromGtkMenus(groups, {
      actionsByFullName: prefixed,
      onActivate: (action) => {
        triggered.push(action);
      },
    });

    expect(built.sections.map((s) => s.title)).toEqual(["File", "View"]);
    expect(built.sections[0].items).toHaveLength(3);
    const fileItems = built.sections[0].items;
    expect(fileItems[0]).toMatchObject({
      kind: "item",
      label: "New Window",
      enabled: true,
      shortcut: "Ctrl+N",
    });
    expect(fileItems[1]).toMatchObject({ kind: "separator" });
    expect(fileItems[2]).toMatchObject({
      kind: "item",
      label: "Unavailable",
      enabled: false,
    });

    const viewItem = built.sections[1].items[0];
    expect(viewItem).toMatchObject({
      kind: "item",
      label: "Show Hidden Files",
      checked: true,
    });

    if (fileItems[0].kind === "item") {
      fileItems[0].activate?.();
    }
    expect(triggered).toEqual(["app.new-window"]);
    expect(formatActionTitle("app.new-window")).toBe("New Window");
  });
});


describe("xdg-app-menu object paths", () => {
  test("pairs an application's menus with its actions, whatever its path", () => {
    const [group] = groupGtkMenus({
      menus: ["/ca/desrt/dconf_editor/menus/appmenu", "/ca/desrt/dconf_editor/menus/menubar"],
      actions: ["/ca/desrt/dconf_editor", "/ca/desrt/dconf_editor/window/1"],
    });
    expect(group!.menuPaths[0]).toEndWith("/menubar");
    expect(group!.paths).toEqual({
      app: "/ca/desrt/dconf_editor",
      win: "/ca/desrt/dconf_editor/window/1",
    });
  });

  test("finds menus that hang under a window (LibreOffice)", () => {
    const [group] = groupGtkMenus({
      menus: ["/org/libreoffice/window/9/menus/menubar"],
      actions: ["/org/libreoffice/window/7", "/org/libreoffice/window/9"],
    });
    expect(group!.paths).toEqual({ win: "/org/libreoffice/window/9" });
  });
});

describe("xdg-app-menu help actions", () => {
  test("moves an app's help actions out of its application menu", () => {
    const entry = (id: string) => ({ kind: "item" as const, id, label: id, enabled: true });
    const split = splitHelpActions([entry("gact:app.about"), entry("gact:app.new-window"), entry("gact:app.help")]);
    expect(split.help.map((e) => e.id)).toEqual(["gact:app.about", "gact:app.help"]);
    expect(split.app.map((e) => e.id)).toEqual(["gact:app.new-window"]);
  });
});

describe("dbusmenu shortcuts, registrar, X11, unity/radio GTK, and Electron app-menu", () => {
  test("formats dbusmenu shortcuts and extracts them from GetLayout", () => {
    expect(formatDbusMenuShortcut({ value: [["Control", "Shift", "S"]] })).toBe("Ctrl+Shift+S");
    expect(formatDbusMenuShortcut([["Alt", "Return"]])).toBe("Alt+Enter");
    expect(formatDbusMenuShortcut([])).toBeUndefined();

    const shortcuts = extractDbusMenuShortcutsFromLayout([
      1,
      [
        0,
        {},
        [
          {
            value: [
              10,
              { label: { value: "_File" } },
              [
                {
                  value: [
                    11,
                    { label: { value: "_Save" }, shortcut: { value: [["Control", "s"]] } },
                    [],
                  ],
                },
              ],
            ],
          },
        ],
      ],
    ]);
    expect(shortcuts.get(11)).toBe("Ctrl+S");
  });

  test("parses AppMenu Registrar GetMenus and X11 xprop output", () => {
    expect(
      parseRegistrarMenus([
        [0, ":1.4", "/"],
        [1234, ":1.5", "/MenuBar/1"],
      ]),
    ).toEqual([{ windowId: 1234, busName: ":1.5", path: "/MenuBar/1" }]);

    const x11 = parseX11WindowMenuProps(`
XID=0x2400003
_NET_WM_PID = 4321
WM_CLASS = "geany", "Geany"
_GTK_UNIQUE_BUS_NAME = ":1.88"
_GTK_WINDOW_OBJECT_PATH = "/com/canonical/unity/gtk/window/0"
_GTK_MENUBAR_OBJECT_PATH = "/com/canonical/unity/gtk/window/0/menus/menubar"
_KDE_NET_WM_APPMENU_SERVICE_NAME:  not found.
`);
    expect(x11).toEqual({
      windowId: 0x2400003,
      pid: 4321,
      wmClasses: ["geany", "Geany"],
      gtkMenus: {
        busName: ":1.88",
        menubarPath: "/com/canonical/unity/gtk/window/0/menus/menubar",
        appmenuPath: undefined,
        appActionPath: undefined,
        winActionPath: "/com/canonical/unity/gtk/window/0",
      },
    });
  });

  test("supports unity./custom action prefixes and stateful radio items in GTK menus", () => {
    const actions = parseGtkActionsDescribeAll({
      "view-mode": [true, "s", [{ value: "grid" }]],
      save: [true, "", []],
    });
    const prefixed = new Map(
      Array.from(actions.entries()).map(([k, v]) => [`unity.${k}`, v]),
    );
    const groups = parseGtkMenusStartResponse([
      [0, 0, [{ label: { value: "_View" }, ":submenu": { value: [1, 0] } }]],
      [
        1,
        0,
        [
          {
            label: { value: "Grid" },
            action: { value: "unity.view-mode" },
            target: { value: "grid" },
          },
          {
            label: { value: "List" },
            action: { value: "unity.view-mode" },
            target: { value: "list" },
          },
          {
            label: { value: "Save" },
            action: { value: "editor.save" },
          },
        ],
      ],
    ]);

    const built = buildSectionsFromGtkMenus(groups, {
      actionsByFullName: prefixed,
      resolveAction: (full) =>
        full.startsWith("editor.") ? actions.get(full.slice("editor.".length)) : undefined,
      onActivate: () => {},
    });

    expect(built.sections[0]?.items[0]).toMatchObject({
      label: "Grid",
      toggleKind: "radio",
      checked: true,
    });
    expect(built.sections[0]?.items[1]).toMatchObject({
      label: "List",
      toggleKind: "radio",
      checked: false,
    });
    expect(built.sections[0]?.items[2]).toMatchObject({
      label: "Save",
      enabled: true,
    });
  });

  test("converts Domicile Electron DomicileBrowserWindow.menu JSON", () => {
    const clicked: number[] = [];
    const raw = JSON.stringify([
      {
        id: 1,
        label: "&File",
        type: "submenu",
        enabled: true,
        visible: true,
        checked: false,
        submenu: [
          {
            id: 2,
            label: "&Save",
            type: "normal",
            enabled: true,
            visible: true,
            checked: false,
            accelerator: "CmdOrCtrl+S",
          },
          {
            id: 3,
            label: "Mode A",
            type: "radio",
            enabled: true,
            visible: true,
            checked: true,
          },
        ],
      },
    ]);
    const menu = buildRemoteMenuFromBrowserAppMenu(raw, (id) => clicked.push(id));
    expect(menu?.source).toBe("app-menu");
    expect(menu?.sections[0]?.title).toBe("File");
    const items = menu?.sections[0]?.items ?? [];
    expect(items[0]).toMatchObject({
      label: "Save",
      shortcut: "Ctrl+S",
      enabled: true,
    });
    expect(items[1]).toMatchObject({
      label: "Mode A",
      toggleKind: "radio",
      checked: true,
    });
    if (items[0]?.kind === "item") items[0].activate?.();
    expect(clicked).toEqual([2]);
  });

  test("discovers Registrar dbusmenu with shortcuts, X11 _GTK_* unity. actions, and Flatpak sandboxAppId", async () => {
    const activated: Array<{ member: string; body: unknown[] }> = [];
    const fakeStream = () =>
      new ReadableStream({
        start(c) {
          c.close();
        },
      });

    const mockPiloti = {
      dbus: {
        match: async () =>
          Ok({
            items: fakeStream(),
            ended: Promise.resolve(Ok(undefined)),
            stop: () => {},
          }),
        call: async (req: {
          destination: string;
          path: string;
          interface: string;
          member: string;
          body?: unknown[];
        }) => {
          if (req.destination === "com.canonical.AppMenu.Registrar" && req.member === "GetMenus") {
            return Ok({ body: [[[77, ":1.55", "/MenuBar/1"]]] });
          }
          if (req.destination === ":1.55" && req.interface === "com.canonical.dbusmenu" && req.member === "GetLayout") {
            return Ok({
              body: [
                1,
                [
                  0,
                  {},
                  [
                    {
                      value: [
                        1,
                        { label: { value: "_File" }, "children-display": { value: "submenu" } },
                        [
                          {
                            value: [
                              2,
                              { label: { value: "_New" }, shortcut: { value: [["Control", "n"]] } },
                              [],
                            ],
                          },
                        ],
                      ],
                    },
                  ],
                ],
              ],
            });
          }
          if (req.destination === "org.freedesktop.DBus" && req.member === "ListNames") {
            return Ok({ body: [[":1.55", "org.example.FlatpakApp"]] });
          }
          if (req.destination === "org.freedesktop.DBus" && req.member === "GetConnectionUnixProcessID") {
            return Ok({ body: [req.body?.[0] === ":1.55" ? 555 : 999] });
          }
          if (req.destination === ":1.88" && req.member === "DescribeAll") {
            return Ok({ body: [{ save: [true, "", []] }] });
          }
          if (req.destination === ":1.88" && req.member === "Start") {
            return Ok({
              body: [
                [
                  [0, 0, [{ label: { value: "_File" }, ":submenu": { value: [1, 0] } }]],
                  [1, 0, [{ label: { value: "_Save" }, action: { value: "unity.save" } }]],
                ],
              ],
            });
          }
          if (req.destination === ":1.88" && req.member === "Activate") {
            activated.push({ member: req.member, body: req.body ?? [] });
            return Ok({ body: [] });
          }
          return Err({ kind: "failed", message: "unhandled" });
        },
      },
    } as unknown as Piloti;

    // 1. Registrar + dbusmenu shortcuts
    let latestMenu: Awaited<ReturnType<typeof buildRemoteMenuFromBrowserAppMenu>> = null;
    const stop1 = await discoverRemoteGlobalMenu(
      mockPiloti,
      {
        pid: 555,
        onUpdate: (m) => {
          latestMenu = m;
        },
      },
      () => false,
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(latestMenu?.source).toBe("dbusmenu");
    expect(latestMenu?.sections[0]?.items[0]).toMatchObject({
      label: "New",
      shortcut: "Ctrl+N",
    });
    stop1();

    // 2. X11 _GTK_* direct path + unity. action activation
    const x11Piloti = {
      dbus: {
        ...mockPiloti.dbus,
        call: async (req: Parameters<typeof mockPiloti.dbus.call>[0]) => {
          if (req.destination === "com.canonical.AppMenu.Registrar") {
            return Ok({ body: [[]] });
          }
          return mockPiloti.dbus.call(req);
        },
      },
    } as unknown as Piloti;

    let x11Menu: typeof latestMenu = null;
    const stop2 = await discoverRemoteGlobalMenu(
      x11Piloti,
      {
        inspectX11Window: async () => ({
          windowId: 0x100,
          pid: 888,
          wmClasses: ["geany"],
          gtkMenus: {
            busName: ":1.88",
            menubarPath: "/com/canonical/unity/gtk/window/0/menus/menubar",
            winActionPath: "/com/canonical/unity/gtk/window/0",
          },
        }),
        onUpdate: (m) => {
          x11Menu = m;
        },
      },
      () => false,
    );
    expect(x11Menu?.source).toBe("gtk-menus");
    const saveItem = x11Menu?.sections[0]?.items[0];
    if (saveItem?.kind === "item") await saveItem.activate?.();
    expect(activated[0]?.body[0]).toBe("save");
    stop2();
  });

  test("handles appmenu-gtk3-module 25.04 lazy DescribeAll after Menus.Start, X11 menubar-only path, and submenu-action", async () => {
    const fakeStream = () =>
      new ReadableStream({
        start(c) {
          c.close();
        },
      });

    // 1. Wayland /org/appmenu/gtk/window/menus/menubar/0: DescribeAll is empty until Menus.Start runs
    let menusStarted = false;
    const calls: Array<{ path: string; member: string; body: unknown[] }> = [];
    const waylandPiloti = {
      dbus: {
        match: async () =>
          Ok({
            items: fakeStream(),
            ended: Promise.resolve(Ok(undefined)),
            stop: () => {},
          }),
        call: async (req: {
          destination: string;
          path: string;
          interface: string;
          member: string;
          body?: unknown[];
        }) => {
          if (req.destination === "com.canonical.AppMenu.Registrar") {
            return Ok({ body: [[]] });
          }
          if (req.destination === "org.freedesktop.DBus" && req.member === "ListNames") {
            return Ok({ body: [[":1.3460"]] });
          }
          if (req.destination === "org.freedesktop.DBus" && req.member === "GetConnectionUnixProcessID") {
            return Ok({ body: [3460] });
          }
          if (req.destination === ":1.3460" && req.member === "Introspect") {
            if (req.path === "/") {
              return Ok({ body: ['<node><node name="org"/></node>'] });
            }
            if (req.path === "/org") {
              return Ok({ body: ['<node><node name="appmenu"/></node>'] });
            }
            if (req.path === "/org/appmenu") {
              return Ok({ body: ['<node><node name="gtk"/></node>'] });
            }
            if (req.path === "/org/appmenu/gtk") {
              return Ok({ body: ['<node><node name="window"/></node>'] });
            }
            if (req.path === "/org/appmenu/gtk/window") {
              return Ok({ body: ['<node><node name="menus"/></node>'] });
            }
            if (req.path === "/org/appmenu/gtk/window/menus") {
              return Ok({ body: ['<node><node name="menubar"/></node>'] });
            }
            if (req.path === "/org/appmenu/gtk/window/menus/menubar") {
              return Ok({ body: ['<node><node name="0"/></node>'] });
            }
            if (req.path === "/org/appmenu/gtk/window/menus/menubar/0") {
              return Ok({
                body: [
                  '<node><interface name="org.gtk.Menus"/><interface name="org.gtk.Actions"/></node>',
                ],
              });
            }
          }
          if (req.destination === ":1.3460" && req.member === "Start") {
            menusStarted = true;
            return Ok({
              body: [
                [
                  [
                    0,
                    0,
                    [
                      {
                        label: { value: "_Fichier" },
                        "submenu-action": { value: "unity.-Fichier-0" },
                        ":submenu": { value: [1, 0] },
                      },
                    ],
                  ],
                  [
                    1,
                    0,
                    [
                      {
                        label: { value: "Disabled Item" },
                        action: { value: "unity.disabled-act" },
                      },
                      {
                        label: { value: "Mode" },
                        action: { value: "unity.mode" },
                        target: { value: "sci" },
                      },
                    ],
                  ],
                ],
              ],
            });
          }
          if (req.destination === ":1.3460" && req.member === "DescribeAll") {
            return Ok({
              body: [
                menusStarted
                  ? {
                      "disabled-act": [false, "", []],
                      mode: [true, "s", [{ value: "sci" }]],
                    }
                  : {},
              ],
            });
          }
          if (req.destination === ":1.3460" && (req.member === "Activate" || req.member === "SetState")) {
            calls.push({ path: req.path, member: req.member, body: req.body ?? [] });
            return Ok({ body: [] });
          }
          return Err({ kind: "failed", message: "unhandled" });
        },
      },
    } as unknown as Piloti;

    let waylandMenu: Awaited<ReturnType<typeof buildRemoteMenuFromBrowserAppMenu>> = null;
    const stopWayland = await discoverRemoteGlobalMenu(
      waylandPiloti,
      {
        pid: 3460,
        onUpdate: (m) => {
          waylandMenu = m;
        },
      },
      () => false,
    );
    expect(waylandMenu?.source).toBe("gtk-menus");
    expect(waylandMenu?.sections[0]?.items[0]).toMatchObject({
      label: "Disabled Item",
      enabled: false,
    });
    expect(waylandMenu?.sections[0]?.items[1]).toMatchObject({
      label: "Mode",
      toggleKind: "radio",
      checked: true,
    });

    waylandMenu?.aboutToShowSection?.(0);
    await new Promise((r) => setTimeout(r, 10));
    expect(calls[0]).toEqual({
      path: "/org/appmenu/gtk/window/menus/menubar/0",
      member: "SetState",
      body: ["-Fichier-0", { signature: "b", value: true }, {}],
    });
    stopWayland();

    // 2. X11 galculator with missing-atom lines and only _GTK_MENUBAR_OBJECT_PATH
    const parsedX11 = parseX11WindowMenuProps(`
XID=0x400003
_NET_WM_PID = 256373
WM_CLASS = "galculator", "Galculator"
_GTK_UNIQUE_BUS_NAME = ":1.3549"
_GTK_APPLICATION_OBJECT_PATH:  no such atom on any window.
_GTK_WINDOW_OBJECT_PATH:  no such atom on any window.
_GTK_MENUBAR_OBJECT_PATH = "/org/appmenu/gtk/window/0"
_GTK_APPMENU_OBJECT_PATH:  no such atom on any window.
`);
    expect(parsedX11).toEqual({
      windowId: 0x400003,
      pid: 256373,
      wmClasses: ["galculator", "Galculator"],
      gtkMenus: {
        busName: ":1.3549",
        menubarPath: "/org/appmenu/gtk/window/0",
        appmenuPath: undefined,
        appActionPath: undefined,
        winActionPath: undefined,
      },
    });

    const x11Calls: Array<{ path: string; member: string; body: unknown[] }> = [];
    const x11GalculatorPiloti = {
      dbus: {
        ...waylandPiloti.dbus,
        call: async (req: {
          destination: string;
          path: string;
          interface: string;
          member: string;
          body?: unknown[];
        }) => {
          if (req.destination === "com.canonical.AppMenu.Registrar") {
            return Ok({ body: [[]] });
          }
          if (req.destination === ":1.3549" && req.member === "Start") {
            return Ok({
              body: [
                [
                  [0, 0, [{ label: { value: "_File" }, ":submenu": { value: [1, 0] } }]],
                  [1, 0, [{ label: { value: "_Quit" }, action: { value: "unity.gtk-quit" } }]],
                ],
              ],
            });
          }
          if (req.destination === ":1.3549" && req.member === "DescribeAll") {
            return Ok({ body: [{ "gtk-quit": [true, "", []] }] });
          }
          if (req.destination === ":1.3549" && req.member === "Activate") {
            x11Calls.push({ path: req.path, member: req.member, body: req.body ?? [] });
            return Ok({ body: [] });
          }
          return Err({ kind: "failed", message: "unhandled" });
        },
      },
    } as unknown as Piloti;

    let x11GalculatorMenu: typeof waylandMenu = null;
    const stopX11 = await discoverRemoteGlobalMenu(
      x11GalculatorPiloti,
      {
        inspectX11Window: async () => parsedX11,
        onUpdate: (m) => {
          x11GalculatorMenu = m;
        },
      },
      () => false,
    );
    const quitItem = x11GalculatorMenu?.sections[0]?.items[0];
    if (quitItem?.kind === "item") await quitItem.activate?.();
    expect(x11Calls[0]).toMatchObject({
      path: "/org/appmenu/gtk/window/0",
      member: "Activate",
    });
    expect(x11Calls[0]?.body[0]).toBe("gtk-quit");
    stopX11();
  });
});
