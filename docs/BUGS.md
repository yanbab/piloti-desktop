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
| ✅ Fixed | Accent colour for GTK 4 (generated `gtk.css`) and Qt (palette file); Chromium, Firefox and cursor cells in [THEMES.md](./THEMES.md) | Themes | M | high |
| ✅ Fixed | Retina: Settings ▸ Displays scale control writes `output.profiles` to `~/.config/piloti/domicile.json` | HiDPI | M | high |
| ⏳ Open | Apps with their own tabs also get our browser tabs | Tabs | L | med |

## 2. VM tests

Run `scripts/try.sh --all full` — last run: **10/12 passed**.

## 3. Suggestions, ranked by cost vs value

| Status | Item | Domain | Cost | Value |
|--------|------|--------|------|-------|
| ✅ Done | Window cycling (`Alt-\``) within same app; reopen last closed window | WM / Tabs | S | high |
| ✅ Done | Folders: "Open With ▸ Other Application…" and "Always open with" | Folders | S | med |
| ✅ Done | Themes: recolor Adwaita folders from accent; "Fix themes" check in Settings | Themes | M | high |
| ✅ Done | Drag a window onto an Overview thumbnail with a live preview | Overview | M | med |
| ✅ Done | Terminal `Ctrl+click` paths and urls | Apps | S | high |
| ⏳ Idea | Settings: search box over all panes; "Reset to defaults" per pane | Settings | S | med |
| ⏳ Idea | X11: "Running X11 apps" list in Monitor; notice when `xwayland-satellite` is missing | X11 | S | med |
| ⏳ Idea | Monitor: memory history graph; pressure warning from `/proc/pressure/memory` | Monitor | M | high |
| ⏳ Idea | Applications / Discover: editor's-pick slides, "Updates" count banner, app of the day | Discover | M | med |
| ⏳ Idea | Dialogs: remember size per app, center on parent, "Fit to content" menu item | WM | M | med |
| ⏳ Idea | Settings: watch wallpaper folders for new images; rotate automatically | Settings | M | med |
| ⏳ Idea | Image / Greeter: first-run welcome in live session; Calamares slideshow; wallpaper & accent on greeter | Image / Greeter | M | med |
| ⏳ Idea | Portals / Polkit: isolated admin prompt module; shared `FolderBrowser` in file chooser; fingerprint & 5-min grace | Portals / Polkit | L | high |
| ⏳ Idea | Updates: PackageKit instead of `pkexec apt` with progress & per-action polkit rules | Updates | L | med |
| ⏳ Idea | Warm up lazy panels (lock screen, power dialog) at idle | Animations | S | med |
| ⏳ Idea | HiDPI: auto-pick 200% scale above 3000 px width | HiDPI | S | med |
