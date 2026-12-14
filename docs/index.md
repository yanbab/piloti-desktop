---
layout: home
title: Piloti Desktop
tagline: A Linux desktop. Built with the web. Runs on Wayland.
description: A Wayland desktop for Linux, built with web technology. Animated icons, GNOME and XDG compatible.
status: Alpha
---

<!--
  The whole page is this file. The hero text is in the header above; each
  "## Heading" below is a section of the page (Install, Apps, Learn more).
  README.md has the same sections: keep both in step.
  Preview: cd docs && bundle exec jekyll serve   (see docs/ARCHITECTURE.md, "Website")
-->

## Install

```bash
# APT repository (piloti-desktop, morewaita-icon-theme, adwaita-colors-icon-theme)
curl -fsSL https://yanbab.github.io/piloti-desktop/apt/piloti.gpg | sudo tee /usr/share/keyrings/piloti-archive-keyring.gpg >/dev/null
sudo tee /etc/apt/sources.list.d/piloti.sources <<'EOF'
Types: deb
URIs: https://yanbab.github.io/piloti-desktop/apt
Suites: current
Components: main
Architectures: amd64
Signed-By: /usr/share/keyrings/piloti-archive-keyring.gpg
EOF
sudo apt update && sudo apt install piloti-desktop morewaita-icon-theme adwaita-colors-icon-theme

# Browser demo
npm install && npm run dev

# Native session (Linux + Domicile)
domicile ./desktop.tsx
```

## Apps

- ![](assets/icons/system-file-manager.svg) **Folders**<br>Grid/list views, emblems, zoom, GIO metadata
- ![](assets/icons/utilities-terminal.svg) **Terminal**<br>Pipes, `Ctrl+R` history, `piloti` CLI
- ![](assets/icons/accessories-text-editor.svg) **Editor**<br>Plain text & Markdown with preview
- ![](assets/icons/internet-web-browser.svg) **Browser**<br>Web apps, tabs, Chrome extensions
- ![](assets/icons/accessories-calculator.svg) **Calculator**<br>Standard and scientific modes
- ![](assets/icons/org.gnome.Loupe.svg) **Viewer**<br>Image viewer with crop & rotate
- ![](assets/icons/org.gnome.Snapshot.svg) **Selfies**<br>Camera photos, video and audio
- ![](assets/icons/system-software-install.svg) **App Store**<br>Browse and install apps & web apps
- ![](assets/icons/preferences-desktop.svg) **Settings**<br>Themes, fonts, dock and wallpaper
- ![](assets/icons/piloti-monitor.svg) **Monitor**<br>CPU, memory and running processes
- ![](assets/icons/piloti-devtools.svg) **DevTools**<br>Logs, REPL, inspector and VFS

## Learn more

### One engine

- Shared Chromium renderer for Wayland compositing, desktop shell, browser & web apps
- One GPU pipeline instead of per-app Electron runtimes; native web APIs & extensions

### Open citizen

- Open and scriptable: JS/CSS plugins, `piloti` CLI, documented shell API
- Modern Linux & FreeDesktop standards: Wayland, D-Bus, GSettings, XDG, `xwayland-satellite`

### Docs

- [Architecture](https://github.com/yanbab/piloti-desktop/blob/main/docs/ARCHITECTURE.md) — engines, windows, modules, code map
- [API](https://github.com/yanbab/piloti-desktop/blob/main/docs/API.md) — shell API, plugins, CLI
- [UI elements](ui.html) — colours, controls, icons
