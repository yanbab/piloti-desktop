import { describe, expect, test } from "bun:test";
import { listApps, type AppsListing } from "@/core/apps/apps-listing";
import type { AppDefinition } from "@/core/data/catalog";
import { WEB_VFS_HOME } from "@/core/files/vfs-paths";
import { parseDesktopEntry } from "xdg-desktop-entry";

const entry = (id: string, name: string, extra = "", exec = id) =>
  parseDesktopEntry(`[Desktop Entry]\nType=Application\nName=${name}\nExec=${exec}\n${extra}`, {
    filePath: `/usr/share/applications/${id}.desktop`,
    baseDir: "/usr/share/applications",
  })!;

const calculator = { id: "calculator", name: "Calculator", iconName: "calculator", builtinComponent: "calculator" } as unknown as AppDefinition;
const external = { id: "gimp", name: "GIMP", iconName: "image" } as unknown as AppDefinition;

const list = (over: Partial<AppsListing>) =>
  listApps({
    catalog: [calculator, external],
    installed: [],
    hidden: [],
    hiddenOverrides: {},
    showHidden: false,
    webApps: [],
    query: "",
    iconUrl: () => undefined,
    ...over,
  });
const names = (over: Partial<AppsListing>) => list(over).map((i) => i.name);

describe("the Applications location", () => {
  test("lists our apps and the installed ones, by name", () => {
    const items = list({ installed: [entry("zed", "Zed"), entry("abiword", "AbiWord")] });
    expect(items.map((i) => [i.id, i.path])).toEqual([
      ["app:xdg:abiword.desktop", "apps://abiword.desktop"],
      ["app:builtin:calculator", "apps://calculator"],
      ["app:xdg:zed.desktop", "apps://zed.desktop"],
    ]);
    expect(items[0].appFile).toBe("/usr/share/applications/abiword.desktop");
  });

  test("shows an app once", () => {
    expect(names({ installed: [entry("zed", "Zed"), entry("zed-copy", "Zed"), entry("calculator", "Calculator")] })).toEqual([
      "Calculator",
      "Zed",
    ]);
  });

  test("shows a hidden app only with hidden items, marked, and as last changed here", () => {
    const hidden = [entry("secret", "Secret", "NoDisplay=true\n")];
    expect(names({ hidden })).toEqual(["Calculator"]);
    expect(list({ hidden, showHidden: true }).find((i) => i.name === "Secret")?.isHidden).toBe(true);
    expect(names({ hidden, hiddenOverrides: { "secret.desktop": false } })).toContain("Secret");
    expect(names({ installed: [entry("zed", "Zed")], hiddenOverrides: { "zed.desktop": true } })).toEqual(["Calculator"]);
  });

  test("lists a web app from the settings, not from its entry", () => {
    const webApps = [{ id: "mail", url: "https://mail.example.org/", title: "Mail" }] as unknown as AppsListing["webApps"];
    const installed = [entry("piloti-webapp-mail", "Mail", "", "piloti-webapp https://mail.example.org/")];
    const items = list({ webApps, installed }).filter((i) => i.name === "Mail");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "app:web:mail",
      path: "https://mail.example.org/",
      appFile: "/usr/share/applications/piloti-webapp-mail.desktop",
    });
    expect(list({ webApps }).find((i) => i.name === "Mail")?.appFile).toStartWith(`${WEB_VFS_HOME}/.local/share/applications/`);
  });

  test("filters by name", () => {
    expect(names({ installed: [entry("zed", "Zed")], query: "ze" })).toEqual(["Zed"]);
  });
});
