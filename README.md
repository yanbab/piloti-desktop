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

- **Live ISO**: boot it to try Piloti or install it. [Download](https://github.com/yanbab/piloti-desktop/releases/latest)
- **Debian**: the `.deb` is on the same page; the APT repository is in [Install](./docs/ARCHITECTURE.md#install).
- **Browser**: the [live demo](https://yanbab.github.io/piloti-desktop/demo/), or `npm install && npm run dev`.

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

- One Chromium for the desktop, windows, browser and web apps
- No per-app Electron runtimes

### Desktop details

- One global menu, even for GTK, X11, Flatpak and Electron apps
- Animated Dock icons: Monitor shows the CPU live
- Windows, tabs and folders reopen where you left them

### Open standards

- JS/CSS plugins and a `piloti` CLI
- Debian base; Wayland, D-Bus, GSettings, XDG

## Docs

[Architecture](./docs/ARCHITECTURE.md) · [API](./docs/API.md) · [UI elements](./docs/ui.html)
