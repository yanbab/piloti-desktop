# Bugs

Condensed 2026-12-10: resolved/dropped items removed, duplicates merged.
Cost: `S` = under half a day, `M` = 1–2 days, `L` = several days or upstream (Domicile). Value = visible UI impact.

## 1. Open items, ranked by cost vs value

Status: ✅ Fixed · ⏳ Open

| Status | Item | Domain | Cost | Value |
|--------|------|--------|------|-------|
| ✅ Fixed | Launcher: review positioning and resizing (double-click resets both; resize min height & dynamic re-clamping fixed) | Shell | S | med |
| ✅ Fixed | Tab bar: drag a tab out of any app (and drop onto same-app windows) | Tabs / Sessions | M | high |
| ✅ Fixed | Startup notification: spinner on the dock icon, timeout toast | Startup | M | med |
| ⏳ Open | Accent colour for GTK 4 (generated `gtk.css`) and Qt (palette file); Chromium, Firefox and cursor cells in [THEMES.md](./THEMES.md) | Themes | M | high |
| ⏳ Open | Retina: works by hand in `domicile.json` (see [LINUX.md](./LINUX.md), HiDPI), untested; a Settings control needs `displays.setScale`, or the shell writing a display profile | HiDPI | M | high |
| ⏳ Open | Apps with their own tabs also get our browser tabs | Tabs | L | med |

## 2. VM tests

Run `scripts/try.sh --all full` — last run: **10/12 passed**.

## 3. Suggestions

- **Window Manager / Tabs:** `Alt-\`` same-app cycling; reopen last closed window; remember dialog sizes per app, center on parent, and "Fit to content" menu item for clipped clients.
- **Animations:** warm up lazy panels (lock screen, power dialog) at idle; drag a window onto an Overview thumbnail with a live preview.
- **Themes:** recolor Adwaita folders from the accent; a "Fix themes" check in Settings (missing Qt or font packages).
- **Settings:** search box over all panes; "Reset to defaults" per pane; watch wallpaper folders for new images; rotate automatically.
- **Applications / Discover:** editor's-pick slides with short text and screenshots; "Updates" banner with count; app of the day.
- **Image / Installer / Greeter:** first-run welcome in the live session (language, keyboard, theme) and USB persistence; Piloti slideshow in Calamares; wallpaper and accent on the greeter.
- **X11 apps:** "Running X11 apps" list in Monitor; notice when `xwayland-satellite` is missing.
- **HiDPI:** auto-pick 200% above 3000 px wide; per-display scale once `setScale` exists.
- **Folders / Desktop:** "Open With ▸ Other Application…" and "Always open with"; per-folder sort and view memory.
- **Dock / Launcher / Startup:** dock spinner while an app starts; inline calculator in the Launcher.
- **Devtools / Shell:** export log as issue report; shell `history` with `Ctrl+R`.
- **Terminal / Editor / Viewer:** `Ctrl+click` on paths opens them; Editor auto-save with recovery; Viewer PDF page jump.
- **Monitor:** memory history graph; pressure warning from `/proc/pressure/memory`.
- **Portals / Polkit:** draw the admin prompt in its own app module; shared `FolderBrowser` pane (Computer, Network, Trash, create-folder) in the file chooser; fingerprint/smart-card messages and 5-minute grace period.
- **Updates:** PackageKit instead of `pkexec apt` for installs, with progress and per-action polkit rules.
- **Menubar / Lock screen:** quick toggles (Wi-Fi, volume); idle auto-lock with dim warning.
