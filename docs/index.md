---
layout: home
title: Piloti Desktop
tagline: A Linux desktop. Built with the web. Runs on Wayland.
description: A Wayland desktop for Linux, built with web technology. Animated icons, GNOME and XDG compatible.
status: Alpha. Early preview, not ready for daily use.
intro: An hybrid Web/Linux desktop shell built on Domicile, a Chromium based Wayland compositor. It allows nice experiments when boundaries between web and native apps are not so important anymore.
---

<!--
  The whole page is this file. The hero text is in the header above; each
  "## Heading" below is a section of the page (Features, Apps, Tech, Docs,
  Install). README.md has the same sections: keep both in step.
  Preview: cd docs && bundle exec jekyll serve   (see docs/GUIDE.md, "Website")
-->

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

- ![](assets/icons/system-file-manager.svg) **Folders**<br>Grid and List views, sort and emblem filtering, zoom slider, GIO/GVfs metadata
- ![](assets/icons/utilities-terminal.svg) **Terminal**<br>Pipes, redirects, `Ctrl+R` history and the `piloti` CLI
- ![](assets/icons/accessories-text-editor.svg) **Editor**<br>Edit plain text and Markdown, with preview
- ![](assets/icons/internet-web-browser.svg) **Browser**<br>Same windows and extensions as web apps
- ![](assets/icons/accessories-calculator.svg) **Calculator**<br>Standard and Scientific
- ![](assets/icons/org.gnome.Loupe.svg) **Viewer**<br>Fast image viewer and crop/rotate editor
- ![](assets/icons/org.gnome.Snapshot.svg) **Selfies**<br>Photos, video and audio from the camera and microphone
- ![](assets/icons/system-software-install.svg) **App Store**<br>Browse and install apps and web apps
- ![](assets/icons/preferences-desktop.svg) **Settings**<br>Appearance, fonts, dock and wallpaper
- ![](assets/icons/piloti-monitor.svg) **Monitor**<br>CPU, memory and running apps
- ![](assets/icons/piloti-devtools.svg) **DevTools**<br>Live logs, REPL, inspector, VFS and storage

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

- [Guide](https://github.com/yanbab/piloti-desktop/blob/main/docs/GUIDE.md): where things are in the code and how to check changes (start here)
- [Architecture](https://github.com/yanbab/piloti-desktop/blob/main/docs/ARCHITECTURE.md): engines, shell, app modules and Domicile
- [Linux](https://github.com/yanbab/piloti-desktop/blob/main/docs/LINUX.md): native Linux notes
- [API](https://github.com/yanbab/piloti-desktop/blob/main/docs/API.md): the shell API
- [Plugins](https://github.com/yanbab/piloti-desktop/blob/main/docs/PLUGINS.md): JS and CSS plugins
- [UI elements](ui.html): colours, controls and icons of the interface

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

A bootable Debian live image is built by the *Build image* workflow, see [debian/iso/README.md](https://github.com/yanbab/piloti-desktop/blob/main/debian/iso/README.md).
