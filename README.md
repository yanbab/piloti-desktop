<p align="center">
  <img src="./docs/assets/piloti-icon.svg" alt="Piloti Desktop Icon" width="112" height="112" />
</p>

# Piloti Desktop

A Linux desktop. Built with the web. Runs on Wayland.

> Alpha. Early preview, not ready for daily use.

An hybrid Web/Linux desktop shell built on [Domicile](https://domicile-desktop.com/), a Chromium based Wayland compositor. It allows nice experiments when boundaries between web and native apps are not so important anymore.

[Live demo](https://yanbab.github.io/piloti-desktop/demo/) · [Website](https://yanbab.github.io/piloti-desktop/)

<p align="center">
  <img src="./docs/assets/screenshot-light.png#gh-light-mode-only" alt="Piloti Desktop with Dock, menu bar and windows" />
  <img src="./docs/assets/screenshot-dark.png#gh-dark-mode-only" alt="Piloti Desktop with Dock, menu bar and windows" />
</p>

This README and the [website](https://yanbab.github.io/piloti-desktop/) share the same sections. When you change one, change the other (`docs/index.md`).

## Features

### Shell

- Wayland window management (SSD/CSD, snapping, Overview, workspaces, Alt+Tab)
- Unified menu bar, system tray, movable Launcher & Control Panel
- Magnifying Dock, Desktop Icons spatial grid & Lock Screen
- Piloti & Adwaita light/dark/high-contrast themes, Papirus mini-theme, plugins & Chrome extensions

### Standards

- FreeDesktop specs: Recents (XBEL), Trash, MimeApps & Globs2, Desktop Entries, Icon Themes, Autostart, Desktop Portals, Notifications, BaseDirs, UserDirs

### Keyboard

- <kbd>Alt</kbd> + <kbd>Space</kbd> or <kbd>Meta</kbd> + <kbd>K</kbd>: Launcher (search apps, windows, actions, URLs)
- <kbd>Alt</kbd> + <kbd>Tab</kbd>: cycle open windows with live thumbnails
- <kbd>Meta</kbd> + <kbd>↑</kbd> or <kbd>F3</kbd>: Overview
- <kbd>Meta</kbd> + <kbd>Alt</kbd> + <kbd>←</kbd> / <kbd>→</kbd>: tile the focused window left or right
- <kbd>Alt</kbd> + <kbd>,</kbd>: Settings

## Apps

- <img src="./docs/assets/icons/system-file-manager.svg" width="20" align="top" alt="" /> **Folders**: Grid and List views, sort and emblem filtering, zoom slider, GIO/GVfs metadata
- <img src="./docs/assets/icons/utilities-terminal.svg" width="20" align="top" alt="" /> **Terminal**: Pipes, redirects, `Ctrl+R` history and the `piloti` CLI
- <img src="./docs/assets/icons/accessories-text-editor.svg" width="20" align="top" alt="" /> **Editor**: Edit plain text and Markdown, with preview
- <img src="./docs/assets/icons/internet-web-browser.svg" width="20" align="top" alt="" /> **Browser**: Same windows and extensions as web apps
- <img src="./docs/assets/icons/accessories-calculator.svg" width="20" align="top" alt="" /> **Calculator**: Standard and Scientific
- <img src="./docs/assets/icons/org.gnome.Loupe.svg" width="20" align="top" alt="" /> **Viewer**: Fast image viewer and crop/rotate editor
- <img src="./docs/assets/icons/org.gnome.Snapshot.svg" width="20" align="top" alt="" /> **Selfies**: Photos, video and audio from the camera and microphone
- <img src="./docs/assets/icons/system-software-install.svg" width="20" align="top" alt="" /> **App Store**: Browse and install apps and web apps
- <img src="./docs/assets/icons/preferences-desktop.svg" width="20" align="top" alt="" /> **Settings**: Appearance, fonts, dock and wallpaper
- <img src="./docs/assets/icons/piloti-monitor.svg" width="20" align="top" alt="" /> **Monitor**: CPU, memory and running apps
- <img src="./docs/assets/icons/piloti-devtools.svg" width="20" align="top" alt="" /> **DevTools**: Live logs, REPL, inspector, VFS and storage

## Tech

**One UI, two engines.** The same React 19 tree runs on native Domicile (Linux, Wayland) and in a browser demo, complete with terminal shell and vfs.

### Web

- **Built with** React, Tailwind, Adwaita tokens and base-ui, on `@domicile-desktop/react`.
- **Layers.** `core/` (plain TypeScript), `platform/` (adapters), `ui/` (React). Imports go down only.
- **Plugins** in JS and CSS, and a documented shell API.

### Native

- **Packaging.** A Debian `.deb`, and a bootable Debian live image.
- **Linux.** Wayland, D-Bus, GSettings, FreeDesktop standards. X11 apps run through `xwayland-satellite`.

## Docs

- [Guide](./docs/GUIDE.md): where things are in the code and how to check changes (start here)
- [Architecture](./docs/ARCHITECTURE.md): engines, shell, app modules and Domicile
- [Linux](./docs/LINUX.md): native Linux notes
- [API](./docs/API.md): the shell API
- [Plugins](./docs/PLUGINS.md): JS and CSS plugins
- [UI elements](./docs/ui.html): colours, controls and icons of the interface

## Install

```bash
# Try it in a browser
bun install
bun run dev            # http://localhost:5173

# Native session (Linux + Domicile)
domicile ./desktop.tsx

# Debian package
npm run build:deb
sudo apt install ./dist/piloti-desktop_<version>-1_all.deb
```

A bootable Debian live image is built by the *Build image* workflow, see [debian/iso/README.md](./debian/iso/README.md).

Checks: `bun test`, `bun run typecheck`, `bun run build`.
