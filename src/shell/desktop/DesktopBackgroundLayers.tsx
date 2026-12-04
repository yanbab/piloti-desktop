import * as React from "react";
import { useDesktopSettings, useSettingsSelector } from "@/ui/context/DesktopStateContext";
import { useOptionalPlugins } from "@/ui/context/PluginsContext";
import {
  resolveBackgroundRenderSpec,
  type BackgroundRenderSpec,
} from "@/core/system/gnome-background";
import type { WallpaperOption } from "@/core/data/catalog";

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

/**
 * Renders the layered desktop background (shading/preset base + optional
 * GNOME `picture-options` /
 * `picture-opacity` image layer) with smooth cross-fade transitions.
 */
export function DesktopBackgroundLayers({
  spec,
}: {
  spec?: BackgroundRenderSpec;
}) {
  const effectiveSpec = useResolvedDesktopBackgroundSpec();
  // Debug mode has no entrances: the wallpaper is there with the first frame.
  const { debugMode } = useDesktopSettings(["debugMode"]);
  const active = spec ?? effectiveSpec;

  const [previousLayer, setPreviousLayer] = React.useState<
    BackgroundRenderSpec["pictureLayer"] | undefined
  >(undefined);
  const currentUrlRef = React.useRef<string | undefined>(
    active.pictureLayer?.backgroundImage
  );
  const previousLayerSnapshotRef = React.useRef<
    BackgroundRenderSpec["pictureLayer"] | undefined
  >(active.pictureLayer);

  React.useEffect(() => {
    const nextUrl = active.pictureLayer?.backgroundImage;
    if (nextUrl === currentUrlRef.current) return;

    if (previousLayerSnapshotRef.current) {
      setPreviousLayer(previousLayerSnapshotRef.current);
    }
    currentUrlRef.current = nextUrl;
    previousLayerSnapshotRef.current = active.pictureLayer;

    const timer = window.setTimeout(() => {
      setPreviousLayer(undefined);
    }, nextUrl ? 350 : 50);
    return () => window.clearTimeout(timer);
  }, [active.pictureLayer]);

  const isDesktopRoot = !spec;
  const [mounted, setMounted] = React.useState(!isDesktopRoot || debugMode);

  React.useEffect(() => {
    if (!isDesktopRoot) return;
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, [isDesktopRoot]);

  return (
    <div
      aria-hidden
      className={
        isDesktopRoot
          ? `pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-500 ease-out ${
              mounted ? "opacity-100" : "opacity-0"
            }`
          : "pointer-events-none absolute inset-0 overflow-hidden"
      }
    >
      {active.baseCss !== "transparent" && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: active.baseCss }}
        />
      )}
      {active.overlayCss && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: active.overlayCss }}
        />
      )}
      {previousLayer && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={previousLayer}
        />
      )}
      {active.pictureLayer && (
        <div
          key={active.pictureLayer.backgroundImage}
          aria-hidden
          className="pointer-events-none absolute inset-0 animate-in fade-in duration-300"
          style={active.pictureLayer}
        />
      )}
    </div>
  );
}
