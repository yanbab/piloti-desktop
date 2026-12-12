import { describe, expect, test } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { discoverInstalledXdgApps } from "@/core/xdg/xdg-desktop-entry";

const DIR = "/var/lib/flatpak/exports/share/applications";
const desktopFile = (id: string) =>
  `[Desktop Entry]\nType=Application\nName=${id}\nExec=/usr/bin/flatpak run ${id}\nCategories=Utility;\nX-Flatpak=${id}\n`;
const FILES: Record<string, string> = {
  [`${DIR}/org.example.Gtk.desktop`]: desktopFile("org.example.Gtk"),
  [`${DIR}/org.example.Kde.desktop`]: desktopFile("org.example.Kde"),
  "/var/lib/flatpak/app/org.example.Gtk/current/active/metadata": "[Application]\nname=org.example.Gtk\nruntime=org.gnome.Platform/x86_64/49\n",
  "/var/lib/flatpak/app/org.example.Kde/current/active/metadata": "[Application]\nname=org.example.Kde\nruntime=org.kde.Platform/x86_64/6.9\n",
};

describe("who draws a Flatpak app's title bar", () => {
  test("the app itself on GNOME's runtime, the shell on the others", async () => {
    const files = {
      readText: async (path: string) => (path in FILES ? Ok(FILES[path]!) : Err({ message: "missing" })),
      readDir: async (dir: string) =>
        Ok(
          Object.keys(FILES)
            .filter((path) => path.startsWith(`${dir}/`) && !path.slice(dir.length + 1).includes("/"))
            .map((path) => ({ name: path.slice(dir.length + 1), fileType: 0 })),
        ),
    };
    const apps = await discoverInstalledXdgApps(files as never, { applicationDirs: [DIR], deferIconDataLoad: true });
    expect(Object.fromEntries(apps.map((app) => [app.appId, app.prefersCsd]))).toEqual({
      "org.example.Gtk": true,
      "org.example.Kde": false,
    });
  });
});
