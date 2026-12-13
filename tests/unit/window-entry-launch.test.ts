import { describe, expect, test } from "bun:test";
import { planEntryLaunch, planFileLaunch } from "@/core/windows/entry-launch";
import { BUILTIN_BY_COMMAND } from "@/core/windows/launch-plan";
import { parseDesktopEntry } from "xdg-desktop-entry";

const entry = (exec: string, extra = "", id = "tool") =>
  parseDesktopEntry(`[Desktop Entry]\nType=Application\nName=Tool\nExec=${exec}\n${extra}`, {
    filePath: `/usr/share/applications/${id}.desktop`,
    baseDir: "/usr/share/applications",
  })!;

const native = { systemServices: true };

describe("opening a .desktop entry", () => {
  test("opens a web app at its address, under its name", () => {
    expect(planEntryLaunch(entry("piloti-webapp https://example.org"), native)).toEqual({
      kind: "web-app",
      url: "https://example.org",
      title: "Tool",
    });
  });

  test("opens our own app for our command", () => {
    const [command, appId] = Object.entries(BUILTIN_BY_COMMAND)[0]!;
    expect(planEntryLaunch(entry(command), native)).toEqual({ kind: "builtin", appId });
  });

  test("runs a terminal program in our Terminal", () => {
    expect(planEntryLaunch(entry("htop", "Terminal=true\n"), native)).toEqual({ kind: "terminal", command: "htop" });
    expect(planFileLaunch(entry("vim %f", "Terminal=true\n"), "/home/u/a.txt")).toEqual({
      kind: "terminal",
      command: "vim /home/u/a.txt",
    });
    expect(planFileLaunch(entry("gimp %f"), "/home/u/a.png")).toEqual({ kind: "program" });
  });

  test("opens our Settings instead of the system's only where programs cannot run", () => {
    const settings = entry("gnome-control-center", "", "org.gnome.Settings");
    expect(planEntryLaunch(settings, native)).toEqual({ kind: "program" });
    expect(planEntryLaunch(settings, { systemServices: false })).toEqual({
      kind: "builtin",
      appId: "settings",
      forceCsd: true,
    });
  });
});
