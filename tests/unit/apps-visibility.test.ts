import { describe, expect, test } from "bun:test";
import { parseUninstallLink, uninstallLink } from "@/core/apps/app-link";
import {
  flatpakIdOf,
  isBuiltinDuplicate,
  isHiddenByDefault,
  overrideDesktopText,
} from "@/core/apps/apps-visibility";
import { parseDesktopEntry } from "@/core/xdg/xdg-desktop-entry";

const entry = (text: string, filePath = "/usr/share/applications/x.desktop") =>
  parseDesktopEntry(text, { filePath, baseDir: "/usr/share/applications" })!;

const builtin = {
  ids: new Set(["texts", "images"]),
  names: new Set(["editor", "viewer"]),
};

describe("apps visibility", () => {
  test("Domicile and session entries are hidden by default, other apps are not", () => {
    const logout = entry("[Desktop Entry]\nType=Application\nName=Log Out\nExec=domicile logout", "/usr/share/applications/domicile-logout.desktop");
    const firefox = entry("[Desktop Entry]\nType=Application\nName=Firefox\nExec=firefox");
    expect(isHiddenByDefault(logout)).toBe(true);
    expect(isHiddenByDefault(firefox)).toBe(false);
    const shown = entry(
      "[Desktop Entry]\nType=Application\nName=Log Out\nExec=domicile logout\nX-Piloti-ShowInApps=true",
      "/usr/share/applications/domicile-logout.desktop",
    );
    expect(isHiddenByDefault(shown)).toBe(false);
  });

  test("every other door to a built-in app is a duplicate", () => {
    const file = entry("[Desktop Entry]\nType=Application\nName=Éditeur\nExec=piloti-texts %F\nX-Piloti-AppId=texts");
    const module = entry(
      "[Desktop Entry]\nType=Application\nName=Editor (module)\nExec=domicile open --app /usr/share/piloti-desktop/apps/texts/texts.js",
    );
    const other = entry("[Desktop Entry]\nType=Application\nName=Text Editor\nExec=gnome-text-editor");
    expect(isBuiltinDuplicate(file, builtin)).toBe(true);
    expect(isBuiltinDuplicate(module, builtin)).toBe(true);
    expect(isBuiltinDuplicate(other, builtin)).toBe(false);
  });

  test("an override sets NoDisplay in the main group and keeps the rest", () => {
    const source = "[Desktop Entry]\nType=Application\nName=A\nNoDisplay=false\nExec=a\n\n[Desktop Action x]\nName=X\n";
    const hidden = overrideDesktopText(source, true, false);
    expect(hidden).toContain("NoDisplay=true");
    expect(hidden).not.toContain("NoDisplay=false");
    expect(hidden).toContain("[Desktop Action x]\nName=X");
    expect(entry(hidden).noDisplay).toBe(true);

    const withoutKey = overrideDesktopText("[Desktop Entry]\nType=Application\nName=A\nExec=a\n", true, false);
    expect(entry(withoutKey).noDisplay).toBe(true);

    const shown = overrideDesktopText(hidden, false, true);
    expect(entry(shown).noDisplay).toBe(false);
    expect(shown).toContain("X-Piloti-ShowInApps=true");
    expect(() => overrideDesktopText("Name=A", true, false)).toThrow();
  });

  test("flatpak apps and their uninstall link", () => {
    const flatpak = entry(
      "[Desktop Entry]\nType=Application\nName=App\nExec=flatpak run org.example.App\nX-Flatpak=org.example.App",
      "/var/lib/flatpak/exports/share/applications/org.example.App.desktop",
    );
    expect(flatpakIdOf(flatpak)).toBe("org.example.App");
    expect(flatpakIdOf(entry("[Desktop Entry]\nType=Application\nName=A\nExec=a"))).toBeNull();
    expect(parseUninstallLink(uninstallLink("org.example.App"))).toBe("org.example.App");
    expect(parseUninstallLink("appstream://org.example.App")).toBeNull();
  });
});
