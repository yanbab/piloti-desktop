/** What others add to the right of the menu bar: plugins, and the apps' tray icons. */
import { useWatch } from "@domicile-desktop/react/use-watch";
import { usePiloti } from "@/platform/shared/piloti";
import { useDesktopSetting } from "@/ui/context/DesktopStateContext";
import { usePlugins } from "@/ui/context/PluginsContext";
import { SystemTrayItem } from "./SystemTray";

// One array while there is nothing, so effects keep still.
const NO_TRAY_ITEMS: NonNullable<ReturnType<typeof usePiloti>["tray"]["items"]> = [];

export function PluginStatusItems() {
  const { statusItems } = usePlugins();
  return (
    <>
      {statusItems.map((item) => (
        <button
          key={item.fullId}
          type="button"
          aria-label={item.tooltip || item.label}
          onClick={() => {
            try {
              item.onClick?.();
            } catch (err) {
              console.error(`[Plugin:${item.pluginId}] status click error:`, err);
            }
          }}
          className="flex h-full shrink-0 cursor-default items-center rounded-ui-control px-2 text-ui-body font-medium outline-none select-none hover-fill:bg-black/8 active:bg-black/14 focus-visible:bg-black/10 dark:hover-fill:bg-white/10 dark:active:bg-white/18 dark:focus-visible:bg-white/12"
        >
          {item.label}
        </button>
      ))}
    </>
  );
}

export function TrayItems() {
  const piloti = usePiloti();
  const enabledPluginIds = useDesktopSetting("enabledPluginIds");
  const trayItems = useWatch(piloti.tray, "change", () => piloti.tray.items) ?? NO_TRAY_ITEMS;
  if (!(enabledPluginIds ?? ["app-indicator"]).includes("app-indicator")) return null;
  return (
    <>
      {trayItems.map((item) => (
        <SystemTrayItem key={item.id} item={item} />
      ))}
    </>
  );
}
