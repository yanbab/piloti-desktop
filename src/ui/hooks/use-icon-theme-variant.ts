import * as React from "react";
import { hostFiles } from "@/core/files/host-files";
import { iconThemeVariant } from "@/core/xdg/icon-theme-variants";
import { listInstalledThemes } from "@/core/xdg/xdg-themes";
import { usePiloti } from "@/platform/shared/piloti";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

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
  return installed && theme ? iconThemeVariant(theme, installed, dark, accent) : theme;
}
