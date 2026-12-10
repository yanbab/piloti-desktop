import * as React from "react";
import { useDesktopSettings, useSettingsSelector } from "@/ui/context/DesktopStateContext";
import { useOptionalPlugins } from "@/ui/context/PluginsContext";
import {
  resolveBackgroundRenderSpec,
  type BackgroundRenderSpec,
} from "@/core/system/gnome-background";
import type { WallpaperOption } from "@/core/data/catalog";
import { markWallpaperReady } from "@/ui/fx/boot-fade";

/**
 * Resolves the active `BackgroundRenderSpec`, honoring any still
 * wallpaper registered by enabled plugins (`pluginWallpapers`).
 */
export function useResolvedDesktopBackgroundSpec(): BackgroundRenderSpec {
  const settings = useDesktopSettings(["gnomeBackground", "wallpaperColorMode", "wallpaperId"]);
  const resolvedTheme = useSettingsSelector((v) => v.resolvedTheme);
  const backgroundSpec = useSettingsSelector((v) => v.backgroundSpec);
  const pluginsCtx = useOptionalPlugins();
  const pluginWallpapers = pluginsCtx?.pluginWallpapers;

  return React.useMemo(() => {
    const pluginWp = pluginWallpapers?.find(
      (w) => w.fullId === settings.wallpaperId || w.id === settings.wallpaperId
    );
    if (!pluginWp) return backgroundSpec;

    const option: WallpaperOption = {
      id: pluginWp.fullId,
      name: pluginWp.name,
      subtitle: pluginWp.subtitle ?? "Plugin Wallpaper",
      category: "Dynamic",
      backgroundCss:
        pluginWp.backgroundCss ??
        "linear-gradient(175deg, #050811 0%, #0c1424 100%)",
      backgroundCssDark: pluginWp.backgroundCssDark,
      imageUrl: pluginWp.imageUrl,
      imageUrlDark: pluginWp.imageUrlDark,
      pluginId: pluginWp.pluginId,
    };

    return resolveBackgroundRenderSpec({
      wallpaperId: option.id,
      wallpaperColorMode: settings.wallpaperColorMode ?? "solid",
      gnomeBackground: settings.gnomeBackground,
      activeWallpaper: option,
      resolvedTheme,
    });
  }, [
    backgroundSpec,
    pluginWallpapers,
    resolvedTheme,
    settings.gnomeBackground,
    settings.wallpaperColorMode,
    settings.wallpaperId,
  ]);
}

type Frame = { key: string; spec: BackgroundRenderSpec; shown: boolean };

const FADE_MS = 320;

/** Once a wallpaper has been drawn, a new view of it (lock screen) starts with it. */
let wallpaperShown = false;

const frameKey = (spec: BackgroundRenderSpec) =>
  JSON.stringify([spec.baseCss, spec.overlayCss, spec.pictureLayer]);

/** The URL inside a `url("...")` background-image, for preloading. */
function pictureUrl(spec: BackgroundRenderSpec): string | undefined {
  const image = spec.pictureLayer?.backgroundImage;
  const match = image ? /url\(\s*["']?(.*?)["']?\s*\)/.exec(String(image)) : null;
  return match?.[1];
}

function BackgroundFrame({ spec, shown }: { spec: BackgroundRenderSpec; shown: boolean }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ opacity: shown ? 1 : 0, transition: `opacity ${FADE_MS}ms ease-out` }}
    >
      {spec.baseCss !== "transparent" && (
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: spec.baseCss }} />
      )}
      {spec.overlayCss && (
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: spec.overlayCss }} />
      )}
      {spec.pictureLayer && (
        <div aria-hidden className="pointer-events-none absolute inset-0" style={spec.pictureLayer} />
      )}
    </div>
  );
}

/**
 * Renders the desktop background. A change is a cross-fade between two whole
 * frames (colour, shading and picture together), after the new picture has
 * loaded, so no bare colour shows between the old and the new one.
 */
export function DesktopBackgroundLayers({
  spec,
  entrance = !spec,
}: {
  spec?: BackgroundRenderSpec;
  /** Fade in when it appears, as the desktop does; thumbnails of it don't. */
  entrance?: boolean;
}) {
  const effectiveSpec = useResolvedDesktopBackgroundSpec();
  // Debug mode has no entrances: the wallpaper is there with the first frame.
  const { debugMode } = useDesktopSettings(["debugMode"]);
  const active = spec ?? effectiveSpec;
  const activeKey = frameKey(active);

  const pending = Boolean(active.pending);
  // At the start nothing is drawn until the picture can be: black, then the wallpaper.
  const [frames, setFrames] = React.useState<Frame[]>(() =>
    entrance && !debugMode && !wallpaperShown && (pending || pictureUrl(active))
      ? []
      : [{ key: activeKey, spec: active, shown: true }],
  );

  React.useEffect(() => {
    let cancelled = false;
    let timer = 0;
    let raf = 0;
    if (pending) return;
    const show = () => {
      if (cancelled) return;
      if (entrance) {
        wallpaperShown = true;
        markWallpaperReady();
      }
      setFrames((prev) => {
        if (prev[prev.length - 1]?.key === activeKey) return prev;
        return [...prev, { key: activeKey, spec: active, shown: false }].slice(-3);
      });
      // Next frame: start the fade, then drop the older frames.
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => {
          if (cancelled) return;
          setFrames((prev) => prev.map((f) => (f.key === activeKey ? { ...f, shown: true } : f)));
          timer = window.setTimeout(() => {
            if (!cancelled) setFrames((prev) => prev.filter((f) => f.key === activeKey));
          }, FADE_MS + 40);
        });
      });
    };
    setFrames((prev) => {
      const last = prev[prev.length - 1];
      return last?.key === activeKey ? prev.map((f) => (f.key === activeKey ? { ...f, spec: active } : f)) : prev;
    });
    const url = pictureUrl(active);
    if (url) {
      const img = new Image();
      img.onload = show;
      img.onerror = show;
      img.src = url;
    } else {
      show();
    }
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
    // `active` follows `activeKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, pending]);

  const [mounted, setMounted] = React.useState(!entrance || debugMode);

  React.useEffect(() => {
    if (!entrance) return;
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, [entrance]);

  return (
    <div
      aria-hidden
      className={
        entrance
          ? `pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-500 ease-out ${
              mounted ? "opacity-100" : "opacity-0"
            }`
          : "pointer-events-none absolute inset-0 overflow-hidden"
      }
    >
      {frames.map((frame) => (
        <BackgroundFrame key={frame.key} spec={frame.spec} shown={frame.shown} />
      ))}
    </div>
  );
}
