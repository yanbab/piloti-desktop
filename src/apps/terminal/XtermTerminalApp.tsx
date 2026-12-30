import { useWindowTitle } from "@/ui/hooks/use-window-title";
import { readClipboardText, runEditCommand, writeClipboardText } from "@/ui/edit/edit-commands";
import { runShellLine, setExecutable } from "@/platform/shared/system-commands";
import * as React from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import "./xterm-overrides.css";
import { TYPEAHEAD_EVENT } from "@/platform/shared/app-bridge";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import type { ShellWindow } from "@/core/ports/shell-host";
import { setDemoApps } from "@/platform/shared/demo-processes";
import { readLoginShells, startShell, type BashSession, type LoginShell } from "@/platform/shared/terminal";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/ui/components/ui/context-menu";
import { HeaderSearch } from "@/ui/components/ui/header-search";
import {
  clampTerminalFontSize,
  loadNerdFont,
  terminalFontFamily,
  findLinksInLine,
  findTerminalMatches,
  stepTerminalMatch,
  type TerminalSearchMatch,
} from "@/apps/terminal/terminal-utils";
import { createRepl, formatValue } from "@/apps/terminal/piloti-repl";
import { createBinCommands, scriptLocals } from "@/apps/terminal/piloti-bin";
import { IMAGE_FILE, imageToSixel } from "@/apps/terminal/terminal-image";
import { ImageAddon } from "@xterm/addon-image";
import { createShellCommands, SHELL_COMMAND_HELP } from "@/apps/terminal/piloti-commands";
import type { TerminalHost } from "@/apps/terminal/host";
import { complete } from "@/apps/terminal/piloti-completion";
import { createProgramIndex } from "@/apps/terminal/piloti-programs";
import { runInTerminal } from "@/apps/terminal/piloti-run";
import {
  formatAbout,
  parseHistory,
  parseHistoryTimes,
  parseShellConfig,
  readShellConfig,
  saveAliases,
  saveEnv,
  saveHistory,
  SHELL_CONFIG,
  SHELL_HISTORY,
} from "@/apps/terminal/piloti-shell-config";
import { PILOTI_VERSION } from "@/core/util/version";
import { runTop } from "@/apps/terminal/piloti-top";
import { ACCENT_COLORS } from "@/core/data/catalog";
import { isGrabbedChord } from "@/core/windows/global-shortcut-list";
import { _ } from "@/core/util/i18n";
import { defineSettings } from "@/core/state/settings";
import { HeaderBar } from "@/ui/components/elements/header-bar";
import { HeaderEdgesContext, useAppChrome } from "@/ui/components/elements/app-chrome";

/** `"piloti"` is the JavaScript REPL; anything else is a shell path from /etc/shells. */
const PILOTI = "piloti";
/** The mode of a window that runs one executable file. */
const RUN = "run";
/** The shell chosen last (a path from /etc/shells, or `piloti`): the next window starts with it. */
const terminalSettings = defineSettings("org.piloti.terminal", { shell: "" });
const AUTOEXEC = "~/.config/piloti-shell/autoexec.psh";

/** The terminal colour tokens, as the page resolves them now (on `element`, which may set its own). */
function terminalTheme(element?: Element | null) {
  const style = getComputedStyle(element ?? document.documentElement);
  const token = (name: string) => style.getPropertyValue(`--ui-terminal-${name}`).trim();
  const foreground = token("label");
  return { background: token("background"), foreground, cursor: foreground, selectionBackground: token("selection") };
}

/**
 * Terminal on xterm.js with two modes: `bash` (the user's shell on a real
 * pseudo-terminal, Linux only) and `piloti-shell` (a JavaScript REPL with the
 * desktop in reach).
 */
/** "Bash", "Zsh", "Piloti Shell": the program name, capitalized, for the menu. */
function shellDisplayName(mode: string): string {
  if (mode === RUN) return _("Run");
  const program = mode === PILOTI ? "piloti-shell" : mode.slice(mode.lastIndexOf("/") + 1);
  return program
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** The desktop settings, kept current. */
function useDesktop(host: TerminalHost): DesktopSettings {
  const [settings, setSettings] = React.useState(() => host.desktop.current());
  React.useEffect(() => {
    setSettings(host.desktop.current());
    return host.desktop.watch(setSettings);
  }, [host]);
  return settings;
}

function useFocused(host: TerminalHost, focusTerminal?: () => void): boolean {
  const [focused, setFocused] = React.useState(false);
  React.useEffect(
    () =>
      host.watchFocus((on) => {
        setFocused(on);
        // Also when it was already "focused": the keyboard may sit on the page, not on xterm.
        if (on) requestAnimationFrame(() => focusTerminal?.());
      }),
    [host, focusTerminal],
  );
  return focused;
}

export function XtermTerminalApp({ host }: { host: TerminalHost }) {
  const { system, vfs } = host;
  const settings = useDesktop(host);
  const focusTerminalRef = React.useRef<() => void>(() => {});
  const focusTerminal = React.useCallback(() => focusTerminalRef.current(), []);
  const focused = useFocused(host, focusTerminal);
  // Keys typed before the session is ready (the shell's typeahead, or the user): sent once it is.
  const pendingInputRef = React.useRef<string[]>([]);
  const sendInput = React.useCallback((data: string) => {
    const session = bashRef.current;
    const repl = replRef.current;
    if (session) session.write(data);
    else if (repl) repl.onData(data);
    else pendingInputRef.current.push(data);
  }, []);
  const flushPending = React.useCallback((session: { write(data: string): unknown }) => {
    for (const data of pendingInputRef.current.splice(0)) session.write(data);
  }, []);
  // Keys the shell caught while this window started (`app-typeahead.ts`).
  React.useEffect(() => {
    const onTypeahead = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (typeof text === "string" && text) sendInput(text);
    };
    window.addEventListener(TYPEAHEAD_EVENT, onTypeahead);
    return () => window.removeEventListener(TYPEAHEAD_EVENT, onTypeahead);
  }, [sendInput]);
  // The desktop's windows, for `windows()` and `top`.
  const windowsRef = React.useRef<readonly ShellWindow[]>([]);
  React.useEffect(
    () =>
      host.shell.watchWindows((windows) => {
        windowsRef.current = windows;
      }),
    [host],
  );
  // The demo has no programs: Piloti Shell only.
  const bashAvailable = !host.simulatedProcesses;
  const [shells, setShells] = React.useState<LoginShell[]>([]);
  // `run:<file>` runs a file (a `.psh` script in Piloti Shell), `exec:<command>`
  // a command line (the Launcher's "Open in Terminal"), else a folder to start in.
  const initial = React.useMemo(() => {
    const path = host.initialPath ?? "";
    const exec = path.startsWith("exec:") && bashAvailable ? path.slice(5) : "";
    const run = path.startsWith("run:") ? path.slice(4) : "";
    const dir = run ? run.slice(0, run.lastIndexOf("/")) || "/" : exec || path.startsWith("exec:") ? "" : path;
    return { run, exec, dir, script: /\.psh$/i.test(run) || (!!run && !bashAvailable) };
  }, [host, bashAvailable]);
  const [mode, setMode] = React.useState<string>(
    initial.exec || (initial.run && !initial.script) ? RUN : initial.run ? PILOTI : bashAvailable ? "" : PILOTI,
  );
  React.useEffect(() => {
    let cancelled = false;
    void readLoginShells(system).then((list) => {
      if (cancelled) return;
      setShells(list);
      if (initial.run || initial.exec || !bashAvailable) return; // the web demo has no shells: they are listed, disabled
      const last = terminalSettings.get("shell");
      const remembered = last === PILOTI ? PILOTI : list.find((s) => s.available && s.path === last)?.path;
      const preferred = list.find((s) => s.available && s.path.endsWith("/bash")) ?? list.find((s) => s.available);
      setMode(remembered ?? preferred?.path ?? PILOTI);
    });
    return () => {
      cancelled = true;
    };
  }, [bashAvailable, host, system, initial]);

  // One menu, sorted by name: piloti-shell among the real shells.
  const menuEntries = React.useMemo(
    () =>
      [
        { value: PILOTI, label: shellDisplayName(PILOTI), available: true },
        ...shells
          .filter(({ path }) => path.split("/").pop() !== "sh")
          .map(({ path, available }) => ({
          value: path,
          label: shellDisplayName(path),
          available,
        })),
      ].sort((a, b) => a.label.localeCompare(b.label)),
    [shells],
  );

  // Where the session is: Piloti Shell's folder, or the title a program sets.
  const [location, setLocation] = React.useState<string | null>(null);
  useWindowTitle(location);

  const hostRef = React.useRef<HTMLDivElement>(null);
  const termRef = React.useRef<Terminal | null>(null);
  const fitRef = React.useRef<FitAddon | null>(null);
  const bashRef = React.useRef<BashSession | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  const [fontDelta, setFontDelta] = React.useState(0);
  // The strip only holds window controls: none when the window is a tab (its tab
  // bar has them) or under the shell's own titlebar.
  const chrome = useAppChrome();
  const edges = React.useContext(HeaderEdgesContext);
  const showStrip =
    chrome.decorations === "host" ? chrome.overlaid === true : chrome.decorations === "client" && edges !== "none";
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchMatches, setSearchMatches] = React.useState<TerminalSearchMatch[]>([]);
  const [searchIndex, setSearchIndex] = React.useState(-1);
  const [hasSelection, setHasSelection] = React.useState(false);
  const searchIndexRef = React.useRef(-1);
  searchIndexRef.current = searchIndex;

  // What the REPL can reach, kept current without restarting the session.
  const live = React.useRef({ settings });
  live.current = { settings };
  const appHost = React.useRef(host);
  appHost.current = host;

  const copySelection = React.useCallback(() => {
    const selected = termRef.current?.getSelection() ?? "";
    if (!selected) return;
    void writeClipboardText(selected);
  }, []);

  const pasteClipboard = React.useCallback(() => {
    void readClipboardText().then((text) => {
      if (text) termRef.current?.paste(text);
    });
  }, []);

  // The Edit menu of the shell (Cut = Copy: a terminal cannot cut).
  React.useEffect(() => {
    const onEdit = (e: Event) => {
      const command = (e as CustomEvent<{ command: string }>).detail?.command;
      if (command === "copy" || command === "cut") copySelection();
      else if (command === "paste") pasteClipboard();
    };
    // Sent to the terminal that had the focus, not to every one open.
    const host = hostRef.current;
    host?.addEventListener("piloti:terminal-edit", onEdit);
    return () => host?.removeEventListener("piloti:terminal-edit", onEdit);
  }, [copySelection, pasteClipboard]);

  const runSearch = React.useCallback(
    (query: string, direction: "first" | "next" | "prev") => {
      const term = termRef.current;
      if (!term) return;
      const matches = findTerminalMatches(term.buffer.active, query);
      setSearchMatches(matches);
      if (matches.length === 0) {
        searchIndexRef.current = -1;
        setSearchIndex(-1);
        term.clearSelection();
        return;
      }
      const nextIndex =
        direction === "first"
          ? 0
          : stepTerminalMatch(matches, searchIndexRef.current, direction === "next");
      searchIndexRef.current = nextIndex;
      setSearchIndex(nextIndex);
      const match = matches[nextIndex];
      if (match) {
        term.select(match.col, match.row, match.length);
        term.scrollToLine(Math.max(0, match.row - Math.floor(term.rows / 2)));
      }
    },
    [],
  );

  const openSearch = React.useCallback(() => {
    setSearchOpen(true);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
  }, []);

  const keyHandlersRef = React.useRef({
    copySelection,
    pasteClipboard,
    openSearch,
  });
  keyHandlersRef.current = {
    copySelection,
    pasteClipboard,
    openSearch,
  };
  // Keeps the current folder for the window's life.
  const resolveRef = React.useRef<(path: string) => string>((path) => path);
  // The commands typed in this window, with their times: `history` shows them.
  const historyRef = React.useRef<{ list: string[]; times: (number | undefined)[]; save?: () => void }>({ list: [], times: [] });
  const [shellCommands] = React.useState(() =>
    createShellCommands({ vfs: () => appHost.current.vfs, open: (path, kind) => appHost.current.open(path, kind),
      history: () =>
        historyRef.current.list.map((command, i) => {
          const at = historyRef.current.times[i];
          return { command, ...(at === undefined ? {} : { date: new Date(at).toISOString() }) };
        }),
      clearHistory: () => {
        historyRef.current.list.length = 0;
        historyRef.current.times.length = 0;
        historyRef.current.save?.();
      },
      color: true,
      icons: () => iconsRef.current,
      columns: () => termRef.current?.cols ?? 80,
      onEnv: (env) => {
        void saveEnv(appHost.current.vfs, resolveRef.current(SHELL_CONFIG), env).catch((error: unknown) => console.warn("[Piloti] could not save the shell env", error));
      },
      onAliases: (aliases) => {
        void saveAliases(appHost.current.vfs, resolveRef.current(SHELL_CONFIG), aliases).catch((error: unknown) => console.warn("[Piloti] could not save the shell aliases", error));
      },
    }),
  );
  resolveRef.current = shellCommands.resolve;
  const [programIndex] = React.useState(() => (bashAvailable ? createProgramIndex(system) : null));
  const replRef = React.useRef<ReturnType<typeof createRepl> | null>(null);
  // Without programs (the demo), `/usr/bin` holds the commands as scripts.
  /** A picture file as sixel text, `columns` wide at most. */
  const showImage = React.useCallback(
    async (path: string, columns?: number) => {
      const bytes = await appHost.current.vfs.read(shellCommands.resolve(path));
      if (!bytes) throw new Error(`${path}: no such file`);
      const term = termRef.current;
      const cell = term && term.cols ? (term.element?.clientWidth ?? 0) / term.cols : 8;
      return imageToSixel(bytes, path, Math.round((columns ?? Math.min(term?.cols ?? 80, 80)) * (cell || 8)));
    },
    [shellCommands],
  );
  /** What a script has in reach besides the shell's names (`help` lists them). */
  const scriptNames = React.useCallback(
    () =>
      bashAvailable
        ? {}
        : scriptLocals({
            builtin: shellCommands.commands,
            vfs: appHost.current.vfs,
            resolve: shellCommands.resolve,
            columns: () => termRef.current?.cols ?? 80,
            icons: () => iconsRef.current,
            image: showImage,
          }),
    [bashAvailable, shellCommands, showImage],
  );
  const [bin] = React.useState(() =>
    bashAvailable
      ? null
      : createBinCommands({
          vfs: () => appHost.current.vfs,
          resolve: (path) => shellCommands.resolve(path),
          run: async (source, name, args) => {
            const repl = replRef.current;
            if (!repl) throw new Error(`${name}: the shell is not ready`);
            return repl.runScript(source, name, { args, locals: scriptNames() });
          },
        }),
  );
  const fileCommands = React.useMemo(() => {
    if (bin) return bin.wrap(shellCommands.commands);
    // With programs (Linux) there are no scripts: `img` and `cat picture` are built in.
    const { cat } = shellCommands.commands;
    return {
      ...shellCommands.commands,
      img: async (...words: unknown[]) => {
        const list = words.map(String);
        const columns = /^\d+$/.test(list[0] ?? "") ? Number(list.shift()) : undefined;
        if (!list.length) throw new Error("img: missing operand");
        const drawn: string[] = [];
        for (const file of list) drawn.push(await showImage(file, columns));
        return drawn.join("\n");
      },
      cat: async (...paths: string[]) =>
        paths.length === 1 && IMAGE_FILE.test(paths[0] ?? "")
          ? ((await showImage(paths[0] ?? "").catch(() => null)) ?? cat(...paths))
          : cat(...paths),
    };
  }, [bin, shellCommands, showImage]);
  const scope = React.useCallback(
    () => ({
      ...fileCommands,
      clear: () => termRef.current?.clear(),
      source: async (path: string, ...args: unknown[]) => {
        const text = await vfs.readText(shellCommands.resolve(String(path)));
        if (text === null) throw new Error(`source: ${path}: no such file`);
        return replRef.current?.runScript(text, String(path), { args, locals: scriptNames() });
      },
      about: async () => formatAbout(await host.computerInfo(), PILOTI_VERSION),
      top: async () => {
        const term = termRef.current;
        const repl = replRef.current;
        if (!term || !repl) return;
        if (host.simulatedProcesses) setDemoApps(windowsRef.current.map((w) => w.appId));
        await runTop({
          sample: () => host.readSample(),
          write: (t) => term.write(t),
          size: () => ({ cols: term.cols, rows: term.rows }),
          capture: repl.capture,
        });
      },
      windows: () => windowsRef.current.map(({ id, appId, title }) => ({ id, appId, title })),
      focus: (id: string) => host.shell.focusWindow(String(id)),
      close: (id: string) => host.shell.closeWindow(String(id)),
      /** `chmod +x file…` / `-x`: Linux sets the bit; the demo has none, a `#!` line stands for it. */
      chmod: async (mode: string, ...files: string[]) => {
        if (mode !== "+x" && mode !== "-x") throw new Error("chmod: only +x and -x are supported");
        if (!files.length) throw new Error("chmod: missing operand");
        const paths = files.map((f) => shellCommands.resolve(String(f)));
        if (bashAvailable) return setExecutable(system, paths, mode === "+x");
        for (const path of paths) {
          const text = await vfs.readText(path);
          if (text === null) throw new Error(`chmod: ${path}: no such file`);
          const marked = text.startsWith("#!");
          if (mode === "+x" && !marked) await vfs.write(path, `#!/usr/bin/env piloti-shell\n${text}`);
          if (mode === "-x" && marked) await vfs.write(path, text.slice(text.indexOf("\n") + 1));
        }
      },
      settings: () => live.current.settings,
      set: (patch: Record<string, unknown>) => host.desktop.update(patch as Partial<DesktopSettings>),
      launch: (appId: string, payload?: string) => host.launch(appId, payload),
      notify: (summary: string, body = "") => host.notify({ summary, body }),
      apps: () => host.apps.list(),
      run: async (cmd: string) => {
        if (!bashAvailable) return { code: 0, stdout: `[web demo] would run: ${cmd}`, stderr: "" };
        const res = await runShellLine(system, cmd);
        return res.match({
          Ok: (ran) => ran,
          Err: (err) => {
            throw new Error(String(err));
          },
        });
      },
      files: host.globals.files,
      piloti: host.globals.piloti,
      help: () =>
        [
          "Commands can be typed shell-style: name arg 'other arg' calls name('arg', 'other arg').",
          "Use $name, $(expression), {...} or [...] to pass JavaScript values.",
          "Other names run programs of $PATH. Tab completes. Arrays of objects print as tables.",
          "",
          SHELL_COMMAND_HELP,
          "source file [arg]  run a script, line by line (or ./file.psh); it gets args",
          ...(bin
            ? [
                "",
                "Commands are scripts in /usr/bin (ls, cat, echo…): read or edit them, add your own.",
                "A script gets args and prints what it returns; also vfs, resolve(path),",
                "getopt(args, 'al'), table(rows, paint?), ansi(code, text), builtin.ls(…).",
                "A deleted one comes back on the next start; builtin.<name> is the original.",
              ]
            : []),
          "top                processes, busiest first (q quits)",
          "clear              clear the screen",
          "",
          "windows()          open windows",
          "focus(id) close(id) focus or close a window (ids from windows())",
          "chmod +x file...   make a file runnable (-x to undo); a .psh runs on a click in Folders",
          "settings()         current settings",
          "set({ ... })       change settings, e.g. set({ themeMode: 'dark' })",
          "launch(appId, p?)  open an app, e.g. launch('nautilus', '/home')",
          "notify(title, b?)  show a notification",
          "apps()             installed applications",
          "about              this computer, neofetch style (about on start: [startup] in piloti-shell.ini)",
          "run(cmd)           run a Linux command, returns { code, stdout, stderr }",
          "files              Domicile's files",
          "piloti             Domicile's desktop plus vfs, desktop, settings, plugins",
        ].join("\n"),
    }),
    [host, system, vfs, shellCommands, fileCommands, bin, scriptNames, bashAvailable],
  );
  // The prompt takes the accent color (24-bit).
  const custom = settings.customAccentHex?.trim() ?? "";
  const accent = /^#[0-9a-f]{6}$/i.test(custom)
    ? custom
    : (ACCENT_COLORS.find((c) => c.id === settings.accentColor)?.hex ?? "#3584e4");
  const accentRef = React.useRef(accent);
  accentRef.current = accent;
  const iconsRef = React.useRef(false);
  const scriptNamesRef = React.useRef(scriptNames);
  scriptNamesRef.current = scriptNames;
  const scopeRef = React.useRef(scope);
  scopeRef.current = scope;

  const lookRef = React.useRef({ settings, fontDelta });
  lookRef.current = { settings, fontDelta };
  // One terminal for the window's life.
  React.useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const look = lookRef.current;
    const family = look.settings.fontMonoFamily.trim();
    const term = new Terminal({
      fontFamily: terminalFontFamily(family),
      fontSize: clampTerminalFontSize(13 * (look.settings.fontScale || 1), look.fontDelta),
      theme: terminalTheme(hostRef.current),
      cursorBlink: true,
      allowProposedApi: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    // Sixel pictures (`img`, `cat picture.png`).
    term.loadAddon(new ImageAddon({ sixelSupport: true }));
    // Nerd Font icons need the symbols loaded before the first `ls`; without them, no icons.
    void loadNerdFont().then((loaded) => {
      iconsRef.current = loaded;
      fitRef.current?.fit();
    });
    term.open(host);
    termRef.current = term;
    focusTerminalRef.current = () => term.focus();
    fitRef.current = fit;
    // One fit now, and the observer's first callback fits again: skip that one.
    try {
      fit.fit();
    } catch {
      /* host not laid out yet */
    }
    let first = true;
    const observer = new ResizeObserver(() => {
      if (first) {
        first = false;
        return;
      }
      try {
        fit.fit();
      } catch {
        /* host not laid out yet */
      }
    });
    observer.observe(host);
    const linkProvider = term.registerLinkProvider({
      provideLinks(bufferLineNumber, callback) {
        const lineText = term.buffer.active.getLine(bufferLineNumber - 1)?.translateToString(true) ?? "";
        const found = findLinksInLine(lineText);
        if (found.length === 0) {
          callback(undefined);
          return;
        }
        callback(
          found.map((link) => ({
            range: {
              start: { x: link.startCol, y: bufferLineNumber },
              end: { x: link.endCol, y: bufferLineNumber },
            },
            text: link.text,
            activate(event, text) {
              if (!event.ctrlKey && !event.metaKey) return;
              if (link.kind === "url") {
                const opener = appHost.current.openUrl;
                if (opener) opener(text);
                else appHost.current.launch("browser", text);
                return;
              }
              const targetPath = text.startsWith("~/") ? text.slice(2) : text;
              appHost.current.open(targetPath, targetPath.endsWith("/") ? "directory" : "file");
            },
          })),
        );
      },
    });
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      // The desktop's own (Alt+Tab, Alt+W…): xterm would keep them from the shell in the demo.
      if (isGrabbedChord(e)) return false;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return true;
      const key = e.key.toLowerCase();
      // Cmd+C/V/X (Super) never reach a program: they copy and paste. Ctrl needs Shift.
      const meta = e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
      if (meta && (key === "c" || key === "x") && termRef.current?.hasSelection()) {
        e.preventDefault();
        keyHandlersRef.current.copySelection();
        return false;
      }
      // Paste: the browser's own paste event reaches xterm (no clipboard permission needed).
      if (meta && key === "v") return false;
      if (e.shiftKey && key === "c") {
        e.preventDefault();
        keyHandlersRef.current.copySelection();
        return false;
      }
      if (e.shiftKey && key === "v") return false;
      // Ctrl+Shift+N / T / W / Q are the window's (New Window, New Tab, Close Tab, Quit), not the shell's.
      if (e.shiftKey && (key === "n" || key === "t" || key === "w" || key === "q")) return false;
      if (e.shiftKey && (key === "f" || key === "h")) {
        e.preventDefault();
        keyHandlersRef.current.openSearch();
        return false;
      }
      if (!e.shiftKey && (e.key === "+" || e.key === "=")) {
        e.preventDefault();
        setFontDelta((d) => Math.min(19, d + 1));
        return false;
      }
      if (!e.shiftKey && (e.key === "-" || e.key === "_")) {
        e.preventDefault();
        setFontDelta((d) => Math.max(-5, d - 1));
        return false;
      }
      if (!e.shiftKey && e.key === "0") {
        e.preventDefault();
        setFontDelta(0);
        return false;
      }
      return true;
    });
    const sub = term.onResize(({ cols, rows }) => bashRef.current?.resize(cols, rows));
    return () => {
      observer.disconnect();
      linkProvider.dispose();
      sub.dispose();
      bashRef.current?.stop();
      bashRef.current = null;
      term.dispose();
      termRef.current = null;
    };
  }, []);

  React.useEffect(() => host.onSelectAll(() => termRef.current?.selectAll()), [host]);
  React.useEffect(() => host.onFind?.(() => keyHandlersRef.current.openSearch()), [host]);

  React.useEffect(() => {
    if (!searchOpen || !searchQuery.trim()) {
      setSearchMatches([]);
      setSearchIndex(-1);
      return;
    }
    runSearch(searchQuery, "first");
  }, [searchOpen, searchQuery, runSearch]);

  // Light and dark switch on the root element, also in automatic mode.
  React.useEffect(() => {
    const observer = new MutationObserver(() => {
      if (termRef.current) termRef.current.options.theme = terminalTheme(hostRef.current);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-interface-theme"] });
    return () => observer.disconnect();
  }, []);

  // The terminal draws its own text: give it the font settings.
  React.useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    const family = settings.fontMonoFamily.trim();
    term.options.fontFamily = terminalFontFamily(family);
    term.options.fontSize = clampTerminalFontSize(13 * (settings.fontScale || 1), fontDelta);
    fitRef.current?.fit();
  }, [settings.fontScale, settings.fontMonoFamily, fontDelta]);

  // The terminal takes the keyboard whenever its window is focused.
  React.useEffect(() => {
    if (focused) termRef.current?.focus();
  }, [focused, mode]);

  // (Re)start the chosen mode when it changes.
  React.useEffect(() => {
    const term = termRef.current;
    if (!term || !mode) return;
    term.reset();
    setLocation(null);
    const titles = term.onTitleChange((title) => setLocation(title || null));
    term.options.theme = terminalTheme(hostRef.current);
    let cancelled = false;
    let input: { dispose(): void } | null = null;

    if (mode === PILOTI) {
      const history = historyRef.current.list;
      const historyTimes = historyRef.current.times;
      history.length = 0;
      historyTimes.length = 0;
      const historyPath = shellCommands.resolve(SHELL_HISTORY);
      historyRef.current.save = () => void saveHistory(vfs, historyPath, history, historyTimes).catch((error: unknown) => console.warn("[Piloti] could not save the command history", error));
      const repl = createRepl({
        history,
        historyTimes,
        onHistory: (list, times) => void saveHistory(vfs, historyPath, list, times).catch((error: unknown) => console.warn("[Piloti] could not save the command history", error)),
        write: (t) => term.write(t),
        scope: () => scopeRef.current(),
        prompt: () => {
          setLocation(shellCommands.shortCwd() || "~");
          const rgb = [1, 3, 5].map((i) => parseInt(accentRef.current.slice(i, i + 2), 16)).join(";");
          return `\x1b[38;2;${rgb}m${shellCommands.shortCwd().replace(/[\x00-\x1f\x7f-\x9f]/g, "?")}>\x1b[0m `;
        },
        aliases: shellCommands.aliases,
        textCommands: new Set(Object.keys(shellCommands.commands).filter((name) => name !== "echo")),
        glob: shellCommands.glob,
        columns: () => term.cols,
        complete: (text) =>
          complete(text, {
            scope: scopeRef.current(),
            programs: async () => [
              ...shellCommands.aliases.keys(),
              ...(programIndex ? await programIndex.all() : bin ? await bin.names() : []),
            ],
            vfs,
            resolve: shellCommands.resolve,
          }),
        programs: bin
          ? bin.programs
          : programIndex
          ? {
              has: async (name) => {
                if (!name.includes("/")) return programIndex.has(name);
                return (await vfs.stat(shellCommands.resolve(name)))?.kind === "file";
              },
              run: (argv, attach) => {
                const [name, ...args] = argv as [string, ...string[]];
                return runInTerminal({
                  start: (onOutput, onExit) =>
                    startShell(
                      system,
                      shellCommands.withEnvironment([name.startsWith("~") ? shellCommands.resolve(name) : name, ...args]),
                      { cols: term.cols, rows: term.rows },
                      onOutput,
                      onExit,
                      { cwd: shellCommands.cwd() },
                    ),
                  write: (data) => term.write(data),
                  attach,
                  // The window keeps it, to resize it and to stop it on closing.
                  hold: (session) => {
                    if (cancelled) session?.stop();
                    else bashRef.current = session;
                  },
                });
              },
            }
          : undefined,
      });
      replRef.current = repl;
      input = term.onData((d) => repl.onData(d));
      flushPending({ write: (d) => repl.onData(d) });
      repl.start(async () => {
        const config = parseShellConfig(await readShellConfig(vfs, shellCommands.resolve(SHELL_CONFIG)));
        shellCommands.setAliases(config.aliases);
        shellCommands.setEnv(config.env);
        const savedHistory = await readShellConfig(vfs, historyPath);
        history.push(...parseHistory(savedHistory));
        historyTimes.push(...parseHistoryTimes(savedHistory));
        if (config.aboutAtStart) await repl.runCommand("about");
        if (initial.dir) await shellCommands.commands.cd(initial.dir).catch(() => undefined);
        const text = await vfs.readText(shellCommands.resolve(AUTOEXEC));
        if (text !== null) await repl.runScript(text, "autoexec.psh", { keepGoing: true });
        if (initial.run) {
          const script = await vfs.readText(initial.run);
          if (script === null) throw new Error(`${initial.run}: no such file`);
          const out = formatValue(await repl.runScript(script, initial.run.slice(initial.run.lastIndexOf("/") + 1), { locals: scriptNamesRef.current() }), term.cols);
          if (out) term.write(`${out.replace(/\r?\n/g, "\r\n")}\r\n`);
        }
      });
    } else if (mode === RUN) {
      input = term.onData(sendInput);
      void startShell(
        system,
        initial.exec ? ["sh", "-c", initial.exec] : [initial.run],
        { cols: term.cols, rows: term.rows },
        (bytes) => term.write(bytes),
        (reason, code) => term.write(`\r\n\x1b[2m[${code === undefined ? reason : `exit ${code}`}]\x1b[0m\r\n`),
        { cwd: initial.dir || undefined },
      ).then((session) => {
        if (!session) return;
        if (cancelled) return session.stop();
        bashRef.current = session;
        flushPending(session);
      });
    } else {
      input = term.onData(sendInput);
      void startShell(
        system,
        mode,
        { cols: term.cols, rows: term.rows },
        (bytes) => term.write(bytes),
        (reason) => term.write(`\r\n\x1b[2m[${reason}]\x1b[0m\r\n`),
        { cwd: initial.dir || undefined },
      ).then((session) => {
        if (!session) return;
        if (cancelled) return session.stop();
        bashRef.current = session;
        flushPending(session);
      });
    }
    term.focus();
    return () => {
      cancelled = true;
      titles.dispose();
      replRef.current?.dispose();
      replRef.current = null;
      input?.dispose();
      bashRef.current?.stop();
      bashRef.current = null;
    };
    // The session restarts on mode change only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, system, vfs, initial, sendInput, flushPending]);

  return (
    <div
      data-window-autofocus
      tabIndex={-1}
      className="relative flex h-full min-h-0 flex-col outline-none"
      style={{ background: "var(--ui-terminal-background)" }}
      onMouseDown={() => requestAnimationFrame(() => termRef.current?.focus())}
      onFocus={(e) => {
        if (e.target === e.currentTarget) termRef.current?.focus();
      }}
    >
      {/* No toolbar: an empty strip for the window controls, only while the shell
          lays them over the page (not as a tab). The shell is chosen in the
          context menu, the search opens with Ctrl+Shift+H or File ▸ Find. */}
      {showStrip && <HeaderBar />}
      {searchOpen && (
        <div
          data-slot="terminal-search"
          className="absolute top-2 right-3 z-10 rounded-[10px] px-1.5 py-1 shadow-ui-menu ui-material-menu"
        >
          <HeaderSearch
            open
            showToggle={false}
            onOpenChange={(open) => {
              setSearchOpen(open);
              if (!open) requestAnimationFrame(() => termRef.current?.focus());
            }}
            query={searchQuery}
            onQueryChange={setSearchQuery}
            placeholder={_("Find")}
            inputRef={searchInputRef}
            onSubmit={(backwards) => runSearch(searchQuery, backwards ? "prev" : "next")}
            status={
              searchQuery.trim()
                ? searchMatches.length > 0
                  ? `${searchIndex + 1}/${searchMatches.length}`
                  : _("%d found", 0)
                : undefined
            }
          />
        </div>
      )}
      {/* The padding is around the host: the fit addon counts rows in the host's
          whole height (border-box), so padding on it would hide the last line. */}
      <ContextMenu
        onOpenChange={(open) => {
          if (open) setHasSelection(Boolean(termRef.current?.hasSelection()));
          else requestAnimationFrame(() => termRef.current?.focus());
        }}
      >
        <ContextMenuTrigger
          className="min-h-0 flex-1 overflow-hidden p-2"
          onMouseDown={(e) => {
            if (e.button === 0) requestAnimationFrame(() => termRef.current?.focus());
          }}
        >
          <div ref={hostRef} className="h-full w-full" />
        </ContextMenuTrigger>
        <ContextMenuContent className="w-52">
          <ContextMenuItem disabled={!hasSelection} onClick={copySelection}>
            {_("Copy")}
            <ContextMenuShortcut>Ctrl+Shift+C</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              // After the menu closed: the terminal must hold the keyboard.
              window.setTimeout(() => {
                termRef.current?.focus();
                void runEditCommand("paste");
              }, 80);
            }}
          >
            {_("Paste")}
            <ContextMenuShortcut>Ctrl+Shift+V</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onClick={() => termRef.current?.selectAll()}>
            {_("Select All")}
            <ContextMenuShortcut>Ctrl+A</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={openSearch}>
            {_("Find")}
            <ContextMenuShortcut>Ctrl+Shift+H</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onClick={() => termRef.current?.clear()}>
            {_("Clear")}
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>{_("Shell")}</ContextMenuSubTrigger>
            <ContextMenuSubContent>
              <ContextMenuRadioGroup
                value={mode}
                onValueChange={(value) => {
                  setMode(String(value));
                  if (bashAvailable) terminalSettings.set("shell", String(value));
                }}
              >
                {menuEntries.map(({ value, label, available }) => (
                  <ContextMenuRadioItem key={value} value={value} disabled={!available}>
                    {label}
                  </ContextMenuRadioItem>
                ))}
              </ContextMenuRadioGroup>
            </ContextMenuSubContent>
          </ContextMenuSub>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => setFontDelta((d) => Math.min(19, d + 1))}>
            {_("Zoom In")}
            <ContextMenuShortcut>Ctrl++</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onClick={() => setFontDelta((d) => Math.max(-5, d - 1))}>
            {_("Zoom Out")}
            <ContextMenuShortcut>Ctrl+-</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem disabled={fontDelta === 0} onClick={() => setFontDelta(0)}>
            {_("Actual Size")}
            <ContextMenuShortcut>Ctrl+0</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </div>
  );
}
