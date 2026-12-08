# Theme support by toolkit

What Piloti sets for each toolkit today. Read from the code; the Qt and X11 rows
were also checked on the VM (Debian 13, 2026-12-08, see "Checked on the VM").
Status words:

- **Works**: set by Piloti and checked on the VM.
- **Set**: Piloti writes the value; the effect on apps is not checked.
- **Not set**: Piloti does nothing for this feature.
- **Unknown**: not checked; do not rely on it.
- **Broken**: reported as failing (see "Known issues").

Piloti's session is `XDG_CURRENT_DESKTOP=Piloti:GNOME` (`piloti-session`,
`piloti`), so GNOME-aware apps and portals treat it as GNOME. The sync code is
the theme engine in `src/core/theme/` (one `ThemeSpec`, one small writer per
target in `targets.ts`, `createThemeApplier` in `apply.ts`), run by
`applyTheme` in `src/platform/native/theme.ts` from one debounced effect in
`src/ui/context/SettingsContext.tsx` (at each startup and after each change).
Applying is idempotent: files and GNOME keys that already hold the value are
not written. It runs only on the native engine (`systemServices`).
Beyond the table below, the engine also writes the accent (GNOME `accent-color`
plus a managed block in `gtk-3.0/gtk.css` and `gtk-4.0/gtk.css`), the GNOME
interface/monospace fonts (GTK `settings.ini`, `[Fonts]` of qt5ct/qt6ct), the
cursor theme and the Qt icon theme. Without the Adwaita-Qt plugin, qt5ct and
qt6ct get `Fusion` instead of an unknown style, and a warning is logged once.

## Support table

| Toolkit | Dark / light | High contrast | Accent colour | Icon theme | Cursor theme |
|---------|--------------|---------------|---------------|------------|--------------|
| **GTK 3** | **Set**: `gtk-application-prefer-dark-theme` in `~/.config/gtk-3.0/settings.ini` and `gtk-theme-name` (Adwaita, or the user's theme). Broken in some apps, see issues | **Set**: `HighContrast` / `HighContrastInverse` only when High Contrast is on, never otherwise | **Not set** | **Works**: `gtk-icon-theme-name` in `settings.ini` and gsettings `icon-theme`, written at each startup (when "sync GNOME settings" is on) | **Set**: `gtk-cursor-theme-name` in `settings.ini` on change (when sync is on); not written at startup |
| **GTK 4 / libadwaita** | **Works**: `gtk-4.0/settings.ini` plus gsettings `color-scheme` (`prefer-dark`/`prefer-light`) | **Set**: as GTK 3 (theme name); libadwaita ignores `gtk-theme-name`, so its own high-contrast handling is **unknown** | **Not set** (libadwaita reads the portal accent on GNOME 47+: **unknown** here) | **Works**: as GTK 3 | **Set**: as GTK 3 |
| **Qt 5** | **Works** if the style follows light/dark: `qt5ct.conf` `[Appearance] style` = `Adwaita` / `Adwaita-Dark`, read through `QT_QPA_PLATFORMTHEME=qt5ct` | **Set**: `Adwaita-Highcontrast` / `…inverse` styles in `qt5ct.conf` | **Not set** | **Set**: `icon_theme` in `qt5ct.conf` (not checked) | **Unknown** |
| **Qt 6** | **Works**, running apps included: as Qt 5, in `qt6ct.conf` (the qt6ct plugin also answers to the name `qt5ct`) | **Set**: as Qt 5 | **Not set** | **Works**: `icon_theme` in `qt6ct.conf`; SVG icons need `qt6-svg-plugins` | **Unknown** |
| **Chromium / Electron** | **Set** indirectly: reads `color-scheme` through the portal or "use GTK" (**unknown**, not checked on the VM) | **Unknown** | **Unknown** | **Unknown** (Chromium uses the GTK icon theme on some builds) | **Unknown** |
| **Firefox** | **Unknown** (follows GTK theme and `color-scheme`) | **Unknown** | **Unknown** | **Unknown** | **Unknown** |
| **X11 apps (XWayland)** | **Works** for xcalc, xedit and xterm (Motif and Tk not checked): they read `/etc/X11/Xresources/piloti-adwaita-<scheme>` (colours and the Terminus font) when they start | **Not set** | **Not set** | **Not set** | **Not set** (no `XCURSOR_THEME`) |
| **Piloti shell and modules** | **Works**: own CSS (Adwaita tokens), `dark` class | **Works**: `highContrast` setting | **Works**: `accentColor` / `customAccentHex` (`--ui-active-accent`) | **Works** (Papirus, Piloti's own) | Not applicable |

## How each value is set

| Mechanism | What | Where in the repo |
|-----------|------|-------------------|
| `~/.config/gtk-3.0/settings.ini` and `gtk-4.0/settings.ini` | `gtk-application-prefer-dark-theme`, `gtk-theme-name`, `gtk-icon-theme-name`, `gtk-cursor-theme-name` | `core/theme/targets.ts` (`gtkSettingsIni`) |
| gsettings / dconf `org.gnome.desktop.interface` | `gtk-theme`, `icon-theme`, `color-scheme` | `gsettingsEntries` |
| `~/.config/qt5ct/qt5ct.conf`, `qt6ct/qt6ct.conf` | `[Appearance] style` | `qtctConf` |
| `QT_QPA_PLATFORMTHEME=qt5ct` | Makes Qt 5 apps read qt5ct and Qt 6 apps read qt6ct | `data/files/usr/bin/piloti-session`, `piloti` |
| `/etc/X11/Xresources/piloti-adwaita-{light,dark}` | X11 colours and font; copied to `$XDG_RUNTIME_DIR/piloti-xresources` (`XENVIRONMENT`) and merged with `xrdb`, again after each light/dark switch | `platform/native/xwayland.ts` |
| `/etc/fonts/conf.d/45-piloti-adwaita-fallback.conf` | A monospace font where "Adwaita Mono" is not installed (Debian 13) | `data/files/etc/fonts/` |
| Portals (`xdg-desktop-portal`) | `color-scheme` read by GTK 4, libadwaita, Chromium | not written by Piloti directly; follows gsettings |
| `GTK_THEME` env var | Overrides everything in GTK; Piloti neither sets nor checks it | none |

Theme, icon, cursor and Qt style lists come from `src/core/xdg/xdg-themes.ts`.
Light/dark names come from `src/core/config/color-scheme.ts`.

## Packages

The `.deb` depends on what Qt and X11 theming need (the image installs without
recommends, so `debian/iso/config/package-lists/piloti.list.chroot` names them
too):

| Package | Without it |
|---------|------------|
| `qt5ct`, `qt6ct` | Qt apps ignore Piloti's style, icons and fonts |
| `adwaita-qt`, `adwaita-qt6` | `Fusion` instead of Adwaita |
| `libqt5svg5`, `qt6-svg-plugins` | Qt finds only a theme's small PNG icons |
| `adwaita-icon-theme-legacy` | Adwaita lacks many standard icon names |
| `xfonts-terminus` | Athena programs get an unsmoothed print font |

`fonts-adwaita` is only recommended: Debian 13 does not have it, hence the
fontconfig fallback.

## Defaults before Piloti writes

`/etc/xdg/` holds system-wide GTK, qt5ct and qt6ct defaults (used by the
installer, which runs as root) and `/etc/skel/.config/` the ones of new users.
`gtk.css` is not shipped: Piloti owns a managed block in it (plugins).

## Checked on the VM

With the shell of this change loaded; environment variable, X resources and font
fallback passed by hand (they come with the package):

- `pcmanfm-qt` (Qt 6) switches between Adwaita and Adwaita-Dark while running,
  with full-size Adwaita icons.
- `qt5ct` (a Qt 5 app) shows Adwaita-Dark and reads the font settings.
- `xcalc` and `xedit` use Terminus, `xterm` a monospace font, in light and dark.

## Known issues

- **GTK 3 dark mode in synaptic and pcmanfm**: they do not follow dark mode
  (cause not identified; both read `settings.ini`, so a hard-coded theme or a
  missing dark variant is likely).
- The Qt platform theme name comes from the session: log out and back in after
  an upgrade.
- Qt 5 apps run through XWayland (`qtwayland5` is not installed).
- GNOME apps do not use Piloti's icon theme everywhere (falls back to high
  contrast or hicolor): see "Later / upstream" in `BUGS.md`.
- No accent colour for GTK or Qt. Ideas: generated `gtk.css` for GTK 4, a
  palette file for Qt.
- No "restart apps to apply" hint: running GTK and X11 apps keep their old theme.

## To do

- Check the installed package after a relogin: `echo $QT_QPA_PLATFORMTHEME`
  says `qt5ct`, and `xcalc` typed in the first Terminal opens.
- Accent colour for GTK 4 and Qt.
- GTK 3 dark mode in synaptic and pcmanfm.
- Fill the **Unknown** cells (Chromium, Electron, Firefox, cursor theme).

## Tests VM

1. Start synaptic and pcmanfm in dark mode: note which ones stay light, and
   run `gsettings get org.gnome.desktop.interface color-scheme`.
2. Start a Qt 5 app and a Qt 6 app (for example `qt5ct`, `pcmanfm-qt`): check
   the style follows light/dark and icons are full size, and that
   `echo $QT_QPA_PLATFORMTHEME` says `qt5ct`.
3. Start Chromium or an Electron app: check it follows light/dark and report
   its icon and cursor themes, to replace the Unknown cells above.
