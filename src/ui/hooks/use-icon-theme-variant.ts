import * as React from "react";
import { hostFiles } from "@/core/files/host-files";
import { iconThemeVariant } from "@/core/xdg/icon-theme-variants";
import { listInstalledThemes } from "@/core/xdg/xdg-themes";
import { usePiloti } from "@/platform/shared/piloti";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

/** The last answer, per viewer: listing the themes takes a while at start. */
const CACHE_KEY = "piloti.icon-theme-variant";

function cachedVariant(look: string): string | undefined {
  try {
    const [key, variant] = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "[]") as string[];
    return key === look ? variant : undefined;
  } catch {
    return undefined;
  }
}

/** The folder of the chosen icon theme for this mode and accent color. */
export function useIconThemeVariant(theme: string, dark: boolean, accent: string): string {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const [installed, setInstalled] = React.useState<readonly string[]>();
  React.useEffect(() => {
    if (!systemServices) return;
    let cancelled = false;
    void listInstalledThemes(hostFiles(piloti)).then((themes) => {
      if (!cancelled) setInstalled([...themes.icons, ...themes.hiddenIcons]);
    });
    return () => {
      cancelled = true;
    };
  }, [piloti, systemServices, theme]);
  const look = `${theme} ${dark ? "dark" : "light"} ${accent}`;
  const variant = installed && theme ? iconThemeVariant(theme, installed, dark, accent) : undefined;
  React.useEffect(() => {
    if (!variant) return;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify([look, variant]));
    } catch {
      // Full or unavailable: the next start lists the themes first.
    }
  }, [look, variant]);
  // Until listed, last time's answer: the plain theme first would draw every icon twice.
  const cached = React.useMemo(() => cachedVariant(look), [look]);
  return variant ?? cached ?? theme;
}
