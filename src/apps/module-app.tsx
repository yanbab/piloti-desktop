/**
 * The runtime of every Domicile app module: the desktop's look and language,
 * followed as they change, the app's host, and its window chrome. A module's
 * `main.tsx` says what to draw.
 */
import { setAppScopes } from "@/core/apps/app-scope";
import "@/ui/styles/globals.css";
import { mount } from "@domicile-desktop/react/mount";
import { useAppDomicile } from "@domicile-desktop/react/domicile-provider";
import type { AppMain } from "@domicile-desktop/sdk/app";
import * as React from "react";
import { applyColors, applyFonts, applyInterface, resolveTheme } from "@/core/config/appearance";
import { forcedScheme, type ResolvedScheme } from "@/core/config/color-scheme";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import { restoreSymbolicIcons, setSymbolicIconResolver } from "@/core/icons/symbolic-icons";
import { moduleAppId } from "@/core/data/app-modules";
import { parseIniText } from "@/core/config/ini";
import { _, ensureLocale, followLocale } from "@/core/util/i18n";
import { loadSystemLanguage } from "@/core/util/system-language";
import {
  buildXdgIconThemeIndex,
  loadXdgIconDataUrl,
  lookupXdgSymbolicIconPath,
} from "@/core/xdg/xdg-icon-theme";
import { createAppModuleHost, readModuleText, type ModuleFiles } from "@/platform/shared/app-module-host";
import {
  AppChromeProvider,
  hostControlInsets,
  type AppChrome,
} from "@/ui/components/elements/app-chrome";
import { installWindowControlsOverlay, watchControlDrags, watchDragRegions, watchTitlebarDoubleClick } from "@/apps/module-overlay";
import { installModuleSelectAll } from "@/core/windows/select-all";
import { isSingleWindowApp } from "@/core/windows/single-window-apps";
import { TITLEBAR_HEIGHT } from "@/core/apps/window-controls-overlay";
import { installEditActions, setKeyTyper } from "@/ui/edit/edit-commands";
import { TextEditHost } from "@/ui/edit/TextEditHost";
import { typeKeyChord } from "@/platform/shared/system-commands";
import type { Vfs } from "@/core/ports/vfs";
import { setFxSpeed } from "@/ui/fx/motion";
import { GlobalTitleTooltip } from "@/ui/components/ui/tooltip";
import { deliverTypeahead, focusWindowAutofocusTarget } from "@/platform/shared/app-bridge";
import { windowShortcutAction } from "@/core/windows/window-shortcuts";
import { closePopupSurface, watchPopupLayer } from "@/ui/hooks/popup-layer";

export type ModuleRuntime = Awaited<ReturnType<typeof createAppModuleHost>> & {
  files: ModuleFiles;
};

export interface ModuleAppOptions {
  appId: string;
  /** The app's name, in English. */
  title: string;
  stateKeys?: readonly string[];
  /** `host`: the shell lays its window controls over the app's header bar. */
  decorations: "server" | "host";
  /** See `ModuleHostOptions`. */
  prepare?: (vfs: Vfs, openFile: string | null) => void;
}

const SYMBOLIC_ICONS_CACHE = ".cache/piloti/symbolic-icons.json";

let themedSymbols: boolean | undefined;

/**
 * As in the shell: only Adwaita draws the interface with its symbolic icons,
 * which the shell has read already. Reading the theme here takes hundreds of
 * calls, so it is only done without the shell's copy, and never twice.
 */
async function applySymbolicIcons(
  themed: boolean,
  files: ModuleFiles,
  reading?: Promise<string | null>,
): Promise<void> {
  if (themed === themedSymbols) return;
  themedSymbols = themed;
  if (!themed) return setSymbolicIconResolver(null);
  const saved = await (reading ?? readModuleText(files, SYMBOLIC_ICONS_CACHE));
  if (!themedSymbols || restoreSymbolicIcons(saved)) return;
  const index = buildXdgIconThemeIndex(files, ["Adwaita"]);
  void setSymbolicIconResolver(async (candidates) => {
    const path = lookupXdgSymbolicIconPath(await index, candidates);
    return path ? loadXdgIconDataUrl(files, path) : undefined;
  });
}

/** The app's own light or dark, from its settings file; `undefined` follows the desktop. */
let ownScheme: ResolvedScheme | undefined;

function applyLook(settings: DesktopSettings, files: ModuleFiles): void {
  const root = document.documentElement;
  applyInterface(root, settings, settings.reduceMotion);
  setFxSpeed(settings.animationSpeed, root);
  applyFonts(root, settings);
  applyColors(root, settings, ownScheme ?? resolveTheme(settings.themeMode, { hour: new Date().getHours() }));
  void applySymbolicIcons(settings.interfaceTheme === "adwaita", files);
}

const APP_SETTINGS = ".config/piloti/apps";
const LOCALE_INI = ".config/piloti/locale.ini";

/** Tells the shell once the app's first drawing is on screen. */
function Drawn({ onDrawn }: { onDrawn: () => void }) {
  React.useEffect(() => {
    const frame = requestAnimationFrame(onDrawn);
    return () => cancelAnimationFrame(frame);
  }, [onDrawn]);
  return null;
}

export function mountModuleApp(
  options: ModuleAppOptions,
  setup: (runtime: ModuleRuntime) => Promise<() => React.ReactNode>,
): AppMain {
  const Boot = () => {
    const domicile = useAppDomicile();
    const multiWindow = !isSingleWindowApp(options.appId);
    const [app, setApp] = React.useState<{
      render: () => React.ReactNode;
      chrome: AppChrome;
      drawn: () => void;
    }>();
    // A new language draws the app again.
    const [locale, setLocale] = React.useState(0);
    // The shell's window controls over our titlebar (not when we are a tab).
    const [overlay, setOverlay] = React.useState({
      visible: true,
      layout: undefined as string | undefined,
      menu: false,
    });

    React.useEffect(() => {
      void (async () => {
        const { files } = domicile;
        const readLocale = () => readModuleText(files, LOCALE_INI);
        // Nothing here waits for the others.
        const symbols = readModuleText(files, SYMBOLIC_ICONS_CACHE);
        const language = Promise.all([readLocale(), loadSystemLanguage(files)]).then(([raw]) => {
          followLocale(raw);
          return ensureLocale();
        });
        const module = await createAppModuleHost(domicile, options);
        await language;
        module.watchDir(".config/piloti", () => {
          void readLocale().then(async (raw) => {
            if (!followLocale(raw)) return;
            await ensureLocale();
            setLocale((n) => n + 1);
          });
        });
        let settings = module.desktop.current();
        setAppScopes(settings.appScopes);
        // Before the first drawing, so no icon pops in.
        const readScheme = async () =>
          forcedScheme(
            parseIniText((await readModuleText(files, `${APP_SETTINGS}/${moduleAppId(options.appId)}.ini`)) ?? "")
              .General?.["color-scheme"],
          );
        const [scheme] = await Promise.all([
          readScheme(),
          applySymbolicIcons(settings.interfaceTheme === "adwaita", files, symbols),
        ]);
        ownScheme = scheme;
        applyLook(settings, files);
        module.watchDir(APP_SETTINGS, () => {
          void readScheme().then((next) => {
            if (next === ownScheme) return;
            ownScheme = next;
            applyLook(settings, files);
          });
        });
        let visible = true;
        const host = options.decorations === "host";
        // Window Controls Overlay: the page knows the free part of its titlebar,
        // the shell where it drags the window.
        let titlebarHeight = TITLEBAR_HEIGHT;
        const geometry = () => ({
          visible,
          insets: visible
            ? hostControlInsets(settings.windowButtonLayout, settings.showWindowMenu)
            : { left: 0, right: 0 },
          height: titlebarHeight,
        });
        const wco = host ? installWindowControlsOverlay(geometry()) : null;
        if (host) {
          watchDragRegions((regions) => {
            const bar = document.querySelector<HTMLElement>('[data-slot="window-titlebar"]');
            if (bar?.offsetHeight) titlebarHeight = bar.offsetHeight;
            wco?.set(geometry());
            module.publish({ dragRegions: regions, titlebarHeight });
          });
          if (multiWindow) {
            // File ▸ New Window, New Tab, Reopen Closed Tab, Close Tab, Quit,
            // Force Quit, and the tab chords of the Window menu. A terminal keeps Ctrl+N/T/W/Q for the shell it runs:
            // it takes the Shift variants (as GNOME Terminal does).
            const terminal = options.appId === "terminal";
            addEventListener("keydown", (e) => {
              const action = windowShortcutAction(e, terminal);
              if (!action) return;
              e.preventDefault();
              module.request({ do: "window-action", action });
            });
          }
          watchTitlebarDoubleClick(() => module.request({ do: "window-action", action: "zoom" }));
          watchControlDrags((on, x, y) => module.request({ do: "drag-window", on, ...(on ? { x, y } : null) }), 5);
          module.onOverlay((next) => {
            visible = next;
            wco?.set(geometry());
            setOverlay({ visible, layout: settings.windowButtonLayout, menu: Boolean(settings.showWindowMenu) });
          });
        }
        setOverlay({ visible, layout: settings.windowButtonLayout, menu: Boolean(settings.showWindowMenu) });
        // One menu on screen: the shell's, or one module's (`popup-layer.ts`).
        watchPopupLayer((open) => {
          if (open) module.request({ do: "popup-opened" });
        });
        module.onClosePopups(closePopupSurface);
        // The window takes the keyboard: so does what the app marked for it.
        addEventListener("focus", focusWindowAutofocusTarget);
        module.onTypeahead(deliverTypeahead);
        module.desktop.watch((next) => {
          applyLook((settings = next), files);
          setAppScopes(next.appScopes);
          wco?.set(geometry());
          setOverlay({ visible, layout: settings.windowButtonLayout, menu: Boolean(settings.showWindowMenu) });
        });
        // "System" follows the time of day.
        window.setInterval(() => applyLook(settings, files), 60_000);
        document.title = _(options.title);
        // Native form controls and the first paint follow the desktop's scheme at once.
        document.documentElement.style.colorScheme = "light dark";
        const render = await setup({ ...module, files });
        installEditActions(module.instance);
        installModuleSelectAll(module.instance);
        setKeyTyper((chord) => typeKeyChord(domicile, chord));
        setApp({
          render,
          // A window started in advance says it once it has what to open.
          drawn: () => module.given ?? module.publish({ ready: true }),
          chrome: { appId: options.appId, decorations: options.decorations },
        });
      })().catch((error) => console.error(`[piloti] ${options.appId} could not start`, error));
    }, [domicile, multiWindow]);

    const chrome = React.useMemo<AppChrome | undefined>(
      () =>
        app && {
          ...app.chrome,
          ...(options.decorations === "host"
            ? {
                overlaid: overlay.visible,
                insets: overlay.visible
                  ? hostControlInsets(overlay.layout, overlay.menu)
                  : hostControlInsets(""),
                buttonInsets: hostControlInsets(overlay.visible ? overlay.layout : ""),
              }
            : null),
        },
      [app, overlay]
    );
    return app && chrome ? (
      <AppChromeProvider value={chrome}>
        <div key={locale} className="flex h-screen flex-col overflow-hidden">
          <Drawn onDrawn={app.drawn} />
          {app.render()}
          <TextEditHost />
          {/* `title` attributes drawn as tooltips, as in the shell. */}
          <GlobalTitleTooltip />
        </div>
      </AppChromeProvider>
    ) : null;
  };
  return mount(Boot);
}
