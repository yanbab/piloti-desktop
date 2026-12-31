<p align="center">
  <img src="./docs/assets/piloti-icon.svg" alt="Piloti Desktop Icon" width="96" height="96" />
</p>

# Piloti Desktop

A Linux desktop. Built with the web. Runs on Wayland.

> Alpha · Early preview

[Live demo](https://yanbab.github.io/piloti-desktop/demo/) · [Deb & Live ISO](https://github.com/yanbab/piloti-desktop/releases/latest) · [Website](https://yanbab.github.io/piloti-desktop/)

<p align="center">
  <img src="./docs/assets/screenshot-light.png#gh-light-mode-only" alt="Piloti Desktop with Dock, menu bar and windows" />
  <img src="./docs/assets/screenshot-dark.png#gh-dark-mode-only" alt="Piloti Desktop with Dock, menu bar and windows" />
</p>

## Install

### Install on Debian / Ubuntu

Download and install piloti-*.deb package. Also xwayland-satellite.deb for X11 support.

### Install on VM / Real hardware

Install from our .iso, based on Debian GNU/Linux.

### APT repository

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
```

### Development

```bash
# Browser demo
npm install && npm run dev

# Native session (Linux + Domicile)
domicile ./desktop.tsx
```

## Apps

- <img src="./docs/assets/icons/system-file-manager.svg" width="20" align="top" alt="" /> **Folders** — Grid/list views, emblems, zoom, GIO metadata
- <img src="./docs/assets/icons/utilities-terminal.svg" width="20" align="top" alt="" /> **Terminal** — Pipes, `Ctrl+R` history, `piloti` CLI
- <img src="./docs/assets/icons/accessories-text-editor.svg" width="20" align="top" alt="" /> **Editor** — Plain text & Markdown with preview
- <img src="./docs/assets/icons/internet-web-browser.svg" width="20" align="top" alt="" /> **Browser** — Web apps, tabs, Chrome extensions
- <img src="./docs/assets/icons/accessories-calculator.svg" width="20" align="top" alt="" /> **Calculator** — Standard and scientific modes
- <img src="./docs/assets/icons/org.gnome.Loupe.svg" width="20" align="top" alt="" /> **Viewer** — Image viewer with crop & rotate
- <img src="./docs/assets/icons/org.gnome.Snapshot.svg" width="20" align="top" alt="" /> **Selfies** — Camera photos, video and audio
- <img src="./docs/assets/icons/system-software-install.svg" width="20" align="top" alt="" /> **App Store** — Browse and install apps & web apps
- <img src="./docs/assets/icons/preferences-desktop.svg" width="20" align="top" alt="" /> **Settings** — Themes, fonts, dock and wallpaper
- <img src="./docs/assets/icons/piloti-monitor.svg" width="20" align="top" alt="" /> **Monitor** — CPU, memory and running processes
- <img src="./docs/assets/icons/piloti-devtools.svg" width="20" align="top" alt="" /> **DevTools** — Logs, REPL, inspector and VFS

## Learn more

### One engine

- Shared Chromium renderer for Wayland compositing, desktop shell, browser & web apps
- One GPU pipeline instead of per-app Electron runtimes; native web APIs & extensions

### Open, modern linux standards

- Open and scriptable: JS/CSS plugins, `piloti` CLI, documented shell API
- Modern Linux & FreeDesktop standards: Wayland, D-Bus, GSettings, XDG, `xwayland-satellite`

### Docs

- [Architecture](./docs/ARCHITECTURE.md) — engines, windows, modules, code map
- [API](./docs/API.md) — shell API, plugins, CLI
- [UI elements](./docs/ui.html) — colours, controls, icons
