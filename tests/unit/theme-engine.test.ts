import { describe, expect, it } from "bun:test";
import { DEFAULT_SETTINGS } from "@/core/config/desktop-settings";
import { qtStylePluginProbe } from "@/platform/native/theme";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createThemeApplier,
  gsettingsEntries,
  gtkAccentCss,
  gtk2Rc,
  gtkSettingsIni,
  compositorThemeConfig,
  qtPalette,
  qtPalettePath,
  qtFontString,
  qtStyleFor,
  fontconfigRenderingConf,
  gtkSettingsEntries,
  FONTCONFIG_USER_CONF,
  qtctConf,
  replaceManagedBlock,
  themeSpecFromSettings,
  upsertIniKeys,
  type ThemeHost,
  type ThemeSpec,
} from "@/core/theme";

const spec = (over: Partial<ThemeSpec> = {}): ThemeSpec => ({
  ...themeSpecFromSettings({ ...DEFAULT_SETTINGS, accentColor: "green", cursorTheme: "Bibata" }, "dark"),
  ...over,
});
import { DEFAULT_ICON_ACCENT_CONFIG, markInheritedAccentIcon, tintIconDataUrl } from "@/core/icons/icon-accent-tint";

describe("theme spec", () => {
  it("follows Piloti's choices only while GNOME sync is on", () => {
    const on = themeSpecFromSettings({ ...DEFAULT_SETTINGS, accentColor: "graphite" }, "light");
    expect(on.gnomeAccent).toBe("slate");
    expect(on.accentHex).toBe("#6f8396");
    expect(on.uiFont).toBe("Adwaita Sans 10");
    const off = themeSpecFromSettings({ ...DEFAULT_SETTINGS, accentColor: "green", syncGnomeSettings: false }, "light");
    expect(off).toMatchObject({ gnomeAccent: null, accentHex: null, iconTheme: "", uiFont: "", gtkTheme: "Adwaita" });
  });

  it("leaves blue and custom colours to the CSS block", () => {
    expect(themeSpecFromSettings({ ...DEFAULT_SETTINGS, accentColor: "blue" }, "dark").accentHex).toBeNull();
    const custom = themeSpecFromSettings({ ...DEFAULT_SETTINGS, customAccentHex: "#AABBCC" }, "dark");
    expect(custom).toMatchObject({ gnomeAccent: null, accentHex: "#aabbcc" });
  });
});

describe("writers", () => {
  it("writes GTK settings.ini keys and keeps the user's", () => {
    const text = gtkSettingsIni("[Settings]\ngtk-xft-dpi=98304\n", spec({ iconTheme: "Papirus" }), ".config/gtk-3.0");
    expect(text).toContain("gtk-xft-dpi=98304");
    // GTK 3 gets the variant from the theme name; GTK 4 keeps prefer-dark.
    expect(text).toContain("gtk-application-prefer-dark-theme=0");
    expect(text).toContain("gtk-shell-shows-menubar=1");
    expect(text).toContain("gtk-theme-name=Adwaita-dark");
    expect(gtkSettingsIni("", spec(), ".config/gtk-4.0")).toContain("gtk-application-prefer-dark-theme=1");
    expect(gtkSettingsIni("", spec(), ".config/gtk-4.0")).toContain("gtk-shell-shows-menubar=1");
    expect(text).toContain("gtk-icon-theme-name=Papirus");
    expect(text).toContain("gtk-cursor-theme-name=Bibata");
    expect(gtkSettingsIni(text, spec({ iconTheme: "Papirus" }), ".config/gtk-3.0")).toBe(text);
  });

  it("leaves an unchanged file as it is, even without a final newline", () => {
    expect(upsertIniKeys("[Settings]\na=1", [["a", "1"]], "Settings")).toBe("[Settings]\na=1");
  });

  it("skips empty GNOME values", () => {
    const keys = gsettingsEntries(spec({ iconTheme: "", gnomeAccent: null })).map((e) => e.key);
    expect(keys).toContain("color-scheme");
    expect(keys).toContain("cursor-theme");
    expect(keys).not.toContain("icon-theme");
    expect(keys).not.toContain("accent-color");
  });

  it("manages only its block of gtk.css", () => {
    const base = "/* mine */\nbutton { color: red; }\n";
    const withAccent = gtkAccentCss(base, spec({ accentHex: "#3a944a" }));
    expect(withAccent).toContain("@define-color accent_bg_color #3a944a;");
    expect(withAccent.startsWith(base)).toBe(true);
    expect(gtkAccentCss(withAccent, spec({ accentHex: "#3a944a" }))).toBe(withAccent);
    expect(gtkAccentCss(withAccent, spec({ accentHex: "#ff0000" }))).toContain("#ff0000");
    expect(gtkAccentCss(withAccent, spec({ accentHex: null }))).toBe(base);
    expect(gtkAccentCss("", spec({ accentHex: null }))).toBe("");
    expect(replaceManagedBlock("x\n", "<a>", "<b>", null)).toBe("x\n");
  });

  it("picks the Qt style: the user's, Adwaita for the scheme, or Fusion without the plugin", () => {
    expect(qtStyleFor(spec({ qtStyle: "Kvantum" }), true)).toBe("Kvantum");
    expect(qtStyleFor(spec({ qtStyle: "" }), true)).toBe("Adwaita-Dark");
    expect(qtStyleFor(spec({ scheme: "light", highContrast: true }), true)).toBe("Adwaita-Highcontrast");
    expect(qtStyleFor(spec(), false)).toBe("Fusion");
  });

  it("writes qtct style, icons and fonts", () => {
    const text = qtctConf("[Appearance]\ncolor_scheme_path=/x\n", spec({ iconTheme: "Papirus" }), true, 6);
    expect(text).toContain("style=Adwaita-Dark");
    expect(text).toContain("icon_theme=Papirus");
    expect(text).toContain("color_scheme_path=/x");
    expect(text).toContain('general="Adwaita Sans,10,-1,5,400');
    expect(text).toContain('fixed="Adwaita Mono,11,-1,5,400');
    expect(qtctConf(text, spec({ iconTheme: "Papirus" }), true, 6)).toBe(text);
    expect(qtFontString("Noto Sans 9.5", 6)).toStartWith('"Noto Sans,9.5,');
    // Qt 5 only reads the 10-field form.
    expect(qtFontString("Noto Sans 9.5", 5)).toBe('"Noto Sans,9.5,-1,5,50,0,0,0,0,0"');
  });

  it("gives Qt GNOME's text scaling in its point sizes", () => {
    expect(qtFontString("Adwaita Sans 10", 6, 1.25)).toStartWith('"Adwaita Sans,12.5,');
    expect(qtctConf("", spec({ textScale: "1.5" }), true, 5)).toContain('general="Adwaita Sans,15,-1,5,50');
    expect(qtFontString("Adwaita Sans 10", 6, Number.NaN)).toStartWith('"Adwaita Sans,10,');
  });
});

describe("font rendering", () => {
  const rendering = (over = {}) => spec({ fontRendering: { antialiasing: "grayscale", hinting: "slight", rgbaOrder: "rgb", ...over } });

  it("defaults to grayscale and slight hinting everywhere", () => {
    expect(spec().fontRendering).toEqual({ antialiasing: "grayscale", hinting: "slight", rgbaOrder: "rgb" });
    const conf = fontconfigRenderingConf(spec())!;
    expect(conf).toContain("<const>hintslight</const>");
    expect(conf).toContain('<edit name="rgba" mode="assign"><const>none</const></edit>');
    expect(conf).toContain("<const>lcddefault</const>");
    const gtk4 = Object.fromEntries(gtkSettingsEntries(spec(), ".config/gtk-4.0"));
    expect(gtk4).toMatchObject({ "gtk-xft-hintstyle": "hintslight", "gtk-xft-rgba": "none", "gtk-font-rendering": "manual" });
    expect(Object.fromEntries(gtkSettingsEntries(spec(), ".config/gtk-3.0"))["gtk-font-rendering"]).toBeUndefined();
    const gnome = Object.fromEntries(gsettingsEntries(spec()).map((e) => [e.key, e.value]));
    expect(gnome).toMatchObject({ "font-antialiasing": "grayscale", "font-hinting": "slight", "font-rgba-order": "rgb" });
  });

  it("uses the subpixel order only with subpixel smoothing", () => {
    const lcd = rendering({ antialiasing: "rgba", rgbaOrder: "bgr", hinting: "none" });
    expect(fontconfigRenderingConf(lcd)).toContain("<const>bgr</const>");
    expect(fontconfigRenderingConf(lcd)).toContain('<edit name="hinting" mode="assign"><bool>false</bool></edit>');
    expect(Object.fromEntries(gtkSettingsEntries(lcd, ".config/gtk-3.0"))["gtk-xft-rgba"]).toBe("bgr");
    expect(gtk2Rc("", lcd)).toContain('gtk-xft-rgba="bgr"');
    expect(gtk2Rc("", lcd)).toContain("gtk-xft-hinting=0");
  });

  it("replaces hand-edited nonsense by the defaults", () => {
    const odd = spec({ fontRendering: { antialiasing: "x", hinting: "y", rgbaOrder: "z" } as never });
    expect(fontconfigRenderingConf(odd)).toContain("<const>hintslight</const>");
  });

  it("leaves everything alone without GNOME sync", () => {
    const off = themeSpecFromSettings({ ...DEFAULT_SETTINGS, syncGnomeSettings: false }, "light");
    expect(off.fontRendering).toBeNull();
    expect(fontconfigRenderingConf(off)).toBeNull();
    expect(gtkSettingsEntries(off, ".config/gtk-4.0").map(([k]) => k)).not.toContain("gtk-font-rendering");
  });

  it("writes the user's fontconfig file through the applier", async () => {
    const files = new Map<string, string>();
    const host: ThemeHost = {
      readText: async (p) => files.get(p) ?? null,
      writeText: async (p, t) => (files.set(p, t), true),
      gsettingsGet: async () => null,
      gsettingsSet: async () => true,
      homeDir: async () => "/home/u",
      adwaitaQtAvailable: async () => true,
      qtPlatformThemeInstalled: async () => true,
    };
    const result = await createThemeApplier(host).apply(spec());
    expect(result.changed).toContain(FONTCONFIG_USER_CONF);
    expect(files.get(FONTCONFIG_USER_CONF)).toContain("hintslight");
  });
});

describe("accent outside GTK", () => {
  it("gives Qt a palette with the accent, and takes only its own back", () => {
    const green = spec();
    const path = qtPalettePath(green, 6)!;
    expect(path).toBe(`.config/qt6ct/colors/piloti-${green.accentHex!.slice(1)}-dark.conf`);
    expect(qtPalette(green, 6).split("\n")[1].split(", ")).toHaveLength(22);
    expect(qtPalette(green, 5).split("\n")[1].split(", ")).toHaveLength(21);
    const base = "[Appearance]\ncustom_palette=false\ncolor_scheme_path=/usr/share/qt6ct/colors/airy.conf\n";
    const on = qtctConf(base, green, true, 6, "/home/u");
    expect(on).toContain("custom_palette=true");
    expect(on).toContain(`color_scheme_path=/home/u/${path}`);
    expect(qtctConf(on, spec({ accentHex: null }), true, 6, "/home/u")).toContain("custom_palette=false");
    const own = "[Appearance]\ncustom_palette=true\ncolor_scheme_path=/home/u/mine.conf\n";
    expect(qtctConf(own, green, true, 6, "/home/u")).toContain("color_scheme_path=/home/u/mine.conf");
    expect(qtPalettePath(spec({ qtStyle: "Kvantum" }), 6)).toBeNull();
  });

  it("sets accent and cursor in the compositor config, keeping the rest", () => {
    const base = '{"shell":"/s.js","theme":{"mode":"dark"}}';
    const text = compositorThemeConfig(base, spec({ accentHex: "#3a944a" }));
    expect(JSON.parse(text)).toEqual({
      shell: "/s.js",
      theme: { mode: "dark", accent_color: "#3a944a", cursor_theme: "Bibata" },
    });
    expect(compositorThemeConfig(text, spec({ accentHex: "#3a944a" }))).toBe(text);
    expect(JSON.parse(compositorThemeConfig(text, spec({ accentHex: null }))).theme.accent_color).toBeUndefined();
    expect(compositorThemeConfig("not json", spec())).toBe("not json");
    expect(compositorThemeConfig("", spec())).toBe("");
    expect(compositorThemeConfig(base, spec({ syncSystem: false }))).toBe(base);
  });
});

function fakeHost(gnome: Record<string, string> = {}, adwaita = true, platformTheme = false) {
  const files = new Map<string, string>();
  const calls = { writes: [] as string[], sets: [] as string[], gets: 0 };
  const host: ThemeHost = {
    readText: async (p) => files.get(p) ?? null,
    writeText: async (p, t) => (files.set(p, t), calls.writes.push(p), true),
    gsettingsGet: async (s, k) => (calls.gets++, gnome[`${s} ${k}`] ?? null),
    gsettingsSet: async (s, k, v) => (gnome[`${s} ${k}`] = v, calls.sets.push(`${k}=${v}`), true),
    homeDir: async () => "/home/u",
    adwaitaQtAvailable: async () => adwaita,
    qtPlatformThemeInstalled: async () => platformTheme,
  };
  return { host, files, calls, gnome };
}

describe("theme applier", () => {
  const IFACE = "org.gnome.desktop.interface";
  const everyKey = (v = "x") => Object.fromEntries(
    ["color-scheme", "gtk-theme", "icon-theme", "cursor-theme", "accent-color", "font-name", "monospace-font-name"]
      .map((k) => [`${IFACE} ${k}`, v]));

  it("writes every target once, then nothing", async () => {
    const { host, files, calls } = fakeHost(everyKey());
    const applier = createThemeApplier(host);
    const first = await applier.apply(spec());
    expect(first.changed).toContain(".config/qt6ct/qt6ct.conf");
    expect(first.changed).toContain(".config/gtk-4.0/gtk.css");
    expect(calls.sets).toContain("color-scheme=prefer-dark");
    expect(files.get(".config/qt5ct/qt5ct.conf")).toContain("style=Adwaita-Dark");

    // Same spec: not even looked at. Rebuilt spec: files and keys already hold it.
    const writes = calls.writes.length;
    expect((await applier.apply(spec())).changed).toEqual([]);
    const again = createThemeApplier(host);
    expect((await again.apply(spec())).changed).toEqual([]);
    expect(calls.writes.length).toBe(writes);
  });

  it("only sets what differs", async () => {
    const dark = Object.fromEntries(gsettingsEntries(spec()).map((e) => [`${e.schema} ${e.key}`, e.value]));
    const { host, calls } = fakeHost({ ...dark, [`${IFACE} color-scheme`]: "prefer-light" });
    await createThemeApplier(host).apply(spec());
    expect(calls.sets).toEqual(["color-scheme=prefer-dark"]);
  });

  it("doesn't retry a key GNOME doesn't have", async () => {
    const { host, calls } = fakeHost({});
    const applier = createThemeApplier(host);
    await applier.apply(spec());
    const gets = calls.gets;
    await applier.apply(spec({ scheme: "light" }));
    expect(calls.gets).toBe(gets);
    expect(calls.sets).toEqual([]);
  });

  it("gives started programs the Qt style when no qt5ct/qt6ct plugin reads the config", async () => {
    const dark = createThemeApplier(fakeHost(everyKey()).host);
    await dark.apply(spec());
    expect(dark.getLaunchEnv()).toEqual({ QT_STYLE_OVERRIDE: "Adwaita-Dark" });
    // A theme switch is a new apply, and the next program gets the new style.
    await dark.apply(spec({ scheme: "light" }));
    expect(dark.getLaunchEnv()).toEqual({ QT_STYLE_OVERRIDE: "Adwaita" });
    // With the plugin, qtXct.conf decides: nothing is forced.
    const withPlugin = createThemeApplier(fakeHost(everyKey(), true, true).host);
    await withPlugin.apply(spec());
    expect(withPlugin.getLaunchEnv()).toEqual({});
  });

  it("warns and falls back to Fusion without Adwaita-Qt", async () => {
    const { host, files } = fakeHost({}, false);
    const result = await createThemeApplier(host).apply(spec());
    expect(result.warnings.join()).toContain("Qt 6");
    expect(files.get(".config/qt6ct/qt6ct.conf")).toContain("style=Fusion");
  });
});

describe("gtk2Rc", () => {
  it("uses Adwaita-dark for the dark scheme and keeps the user's lines", () => {
    const dark = gtk2Rc('gtk-button-images=1\n', spec({ scheme: "dark", gtkTheme: "Adwaita-dark" }));
    expect(dark).toContain('gtk-theme-name="Adwaita-dark"');
    expect(dark).toContain("gtk-button-images=1");
    expect(gtk2Rc(dark, spec({ scheme: "light", gtkTheme: "Adwaita" }))).toContain('gtk-theme-name="Adwaita"');
  });
});

describe("Qt style plugin probe", () => {
  it("lists the folders that exist even when others don't", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-qt-"));
    fs.writeFileSync(path.join(dir, "adwaita.so"), "");
    // As on Debian: one folder has the plugin, the /usr/lib/qt5 and lib64 ones don't exist.
    const run = Bun.spawnSync(qtStylePluginProbe(`${dir} ${dir}/missing ${dir}/*/styles`));
    expect(run.exitCode).toBe(0);
    expect(run.stdout.toString()).toContain("adwaita.so");
    fs.rmSync(dir, { recursive: true });
  });
});

describe("Adwaita folders", () => {
  it("follow the accent, gradient stops included; other Adwaita icons don't", () => {
    const svg = '<svg><stop stop-color="#62a0ea"/><path d="m0" fill="#438de6"/></svg>';
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const marked = markInheritedAccentIcon(url, "/usr/share/icons/Adwaita/scalable/places/folder.svg", DEFAULT_ICON_ACCENT_CONFIG)!;
    const tinted = decodeURIComponent(tintIconDataUrl(marked, "#d56199")!);
    expect(tinted).toContain(".accent-stop{stop-color:#d56199!important}");
    expect(tinted).toContain('class="accent-stop"');
    expect(tinted).toContain('class="accent-darker"');
    expect(markInheritedAccentIcon(url, "/usr/share/icons/Adwaita/scalable/places/user-trash.svg", DEFAULT_ICON_ACCENT_CONFIG)).toBe(url);
  });
});
