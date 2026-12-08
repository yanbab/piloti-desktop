# Bugs

Condensed 2026-12-08 against v0.14.0: resolved and low-value items dropped, duplicates merged.
Cost: S = under half a day, M = a day or two, L = several days or upstream (Domicile) work. Value = visible UI impact.

## 1. Open items, ranked by cost vs value

| Item | Domain | Cost | Value |
|------|--------|------|-------|
| `app-dark-mode` plugin fails in a loop: it reads `piloti.desktop.apps`, but `getSetting`/`setSetting` are on `piloti.apps` | Plugins | S | high |
| Resizing up or down enlarges the window in height, like Windows | Window Manager | S | med |
| Alt-` cycles the windows of one app; count badge on grouped Alt-Tab entries | Alt-Tab | S | med |
| Launcher: review positioning and resizing | Shell | S | med |
| Piloti shell: `export` saved in the ini; `history` with `!!` and Ctrl+R | Piloti shell | S | low |
| Tab bar: drag a tab out of any app; Ctrl+Shift+T reopens the last closed tab, also after restart | Tabs / Sessions | M | high |
| Accent colour for GTK 4 (generated `gtk.css`) and Qt (palette file); Chromium, Firefox and cursor cells in [THEMES.md](./THEMES.md) | Themes | M | high |
| GTK app menus (mousepad, nautilus) open upwards (**not reproduced** on the VM: needs the output size and toplevel offset Domicile reports); no shadow on them | Window Manager | M | med |
| Adwaita window/content background (dark/light), fewer background colours | Design | M | med |
| Startup notification: spinner on the dock icon, timeout toast | Startup | M | med |
| Devtools: export the log, `category:api` search, copy a State file as JSON | Devtools | M | med |
| Launches the shell does not make (terminal, `xdg-open`, D-Bus) show no feedback: needs launch tokens from Domicile (`domicile-startup-notification.md`) | Startup | L | med |
| Apps launched through a portal (synaptic) show a Qt6 dialog, not a Piloti one (Opus, user approval required) | Portals | L | med |
| Retina: waits for `displays.setScale` from Domicile (see LINUX.md, HiDPI); never `--force-device-scale-factor` (breaks `vmwgfx`) | HiDPI | L | high |
| Apps with their own tabs also get our browser tabs | Tabs | L | med |

**Upstream / later:** GNOME apps ignore the icon theme (yelp content too small); idle gpu-process about 6 % CPU (measure on the VM).

**Parked by the user (do not start):** VFS `apps://` duplicates and Tracker emblems; shell `&&`, `>>`, prompt, `autoexec.psh`; tiling/panels in the WM; session manager limits (tab order after restore, pinned and closed-tab state).

## 2. Tests VM (unverified since v0.13/v0.14; the images are not tested)

Run `scripts/try.sh --all full`, then:

1. **Image and installer:** the ISO boots to the splash and greetd auto-login; Calamares installs on an empty disk (UEFI, then BIOS) and reboots into Piloti.
2. **Themes:** after a relogin `pcmanfm-qt` is dark with full icons and follows a light/dark switch; `qt5ct` looks like `qt6ct`; `xcalc`/`xedit` use Terminus.
3. **X11 apps:** `xterm` opens from Terminal, Launcher and a Command plugin; `Xwayland` exits with the app; the first `xcalc` after login works; `pkexec` apps (Synaptic) open.
4. **WM / apps:** Alt-Tab groups an app's windows; module Edit menu works; Terminal Ctrl+Shift+C/V and no empty strip (first line selectable); Editor recents and Markdown preview.
5. **Overview:** first opening is as quick as the next; windows move straight to place; clicking a desktop thumbnail zooms from it.
6. **Settings / Monitor / Folders:** Wallpapers grid stays responsive; zram/zswap split matches `zramctl`; `smb://localhost/` guest and login (`scripts/vm-samba.sh`); a newly installed app shows its dock icon without a shell restart.

## 3. Suggestions (one or two per domain)

- **WM / Tabs:** reopen last closed window.
- **Themes:** recolor Adwaita folders from the accent; a "Fix themes" check (missing Qt/font packages).
- **Settings:** a search box over all panes; "Reset to defaults" per pane.
- **Folders:** "Open With ▸ Other Application…" and "Always open with"; per-folder sort and view memory.
- **Dock / Launcher:** inline calculator in the Launcher.
- **Terminal / Editor:** Ctrl+click on paths opens them; Editor auto-save with recovery.
- **Monitor / Lock screen:** memory pressure warning; idle auto-lock with dim warning.
- **HiDPI / Image:** auto-pick 200% above 3000 px wide; wallpaper and accent on the greeter.
