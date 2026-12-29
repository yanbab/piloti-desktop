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

- <img src="./docs/assets/icons/system-file-manager.svg" width="20" align="top" alt="" /> **Folders** — Grid/list views, emblems, zoom, GIO metadata
- <img src="./docs/assets/icons/utilities-terminal.svg" width="20" align="top" alt="" /> **Terminal** — Pipes, `Ctrl+R` history, pictures and icons in `ls`, `piloti` CLI
- <img src="./docs/assets/icons/accessories-text-editor.svg" width="20" align="top" alt="" /> **Editor** — Plain text & Markdown with preview
- <img src="./docs/assets/icons/internet-web-browser.svg" width="20" align="top" alt="" /> **Browser** — Web apps, tabs, Chrome extensions
- <img src="./docs/assets/icons/accessories-calculator.svg" width="20" align="top" alt="" /> **Calculator** — Standard and scientific modes
- <img src="./docs/assets/icons/org.gnome.Loupe.svg" width="20" align="top" alt="" /> **Viewer** — Image viewer with crop & rotate
- <img src="./docs/assets/icons/org.gnome.Snapshot.svg" width="20" align="top" alt="" /> **Selfies** — Camera photos, video and audio
- <img src="./docs/assets/icons/system-software-install.svg" width="20" align="top" alt="" /> **App Market** — Flatpak, Debian packages and web apps in one place
- <img src="./docs/assets/icons/preferences-desktop.svg" width="20" align="top" alt="" /> **Settings** — Themes, fonts, dock and wallpaper
- <img src="./docs/assets/icons/piloti-monitor.svg" width="20" align="top" alt="" /> **Monitor** — CPU, memory and running processes
- <img src="./docs/assets/icons/piloti-devtools.svg" width="20" align="top" alt="" /> **DevTools** — Logs, REPL, inspector and VFS

## Learn more

### One engine

- One Chromium for the desktop, the windows, the browser and web apps
- One GPU pipeline instead of per-app Electron runtimes; native web APIs & extensions

### Desktop details

- One global menu at the top, also for GTK, X11, Flatpak and Electron apps
- Animated Dock icons: Monitor shows the CPU live
- The same tabs and shortcuts in every app; detach or merge tabs
- Windows and folders reopen where you left them
- Updates install at restart

### Open, modern Linux standards

- Open and scriptable: JS/CSS plugins, `piloti` CLI, documented shell API
- Debian base; Wayland, D-Bus, GSettings, XDG, `xwayland-satellite`
- A browser demo that can sync a real folder of your computer (Chromium)

### Docs

- [Architecture](./docs/ARCHITECTURE.md) — engines, windows, modules, code map
- [API](./docs/API.md) — shell API, plugins, CLI
- [UI elements](./docs/ui.html) — colours, controls, icons
