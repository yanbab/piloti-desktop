/** The menu bar's status icons: they open the control panel and the notifications. */
import * as React from "react";
import { _ } from "@/core/util/i18n";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/ui/components/ui/dropdown-menu";
import { useDesktopSettings, useUpdateSettings, useWindowActions, useWindowManagerSelector } from "@/ui/context/DesktopStateContext";
import { ControlPanel, FloatingNotifications } from "./ControlPanel";
import { StatusIcons } from "./StatusIcons";

/** `anchorRef`: the last button of the bar, whose end the panel lines up with. */
export function ControlPanelButton({ anchorRef }: { anchorRef: React.RefObject<HTMLElement | null> }) {
  const controlPanelOpen = useWindowManagerSelector((wm) => wm.controlPanelOpen);
  const { setLauncherOpen, setControlPanelOpen } = useWindowActions();
  const settings = useDesktopSettings(["soundOverAmplification", "volume"]);
  const updateSettings = useUpdateSettings();
  const controlPanelPopupRef = React.useRef<HTMLDivElement | null>(null);

  return (
    <DropdownMenu
      modal={false}
      open={controlPanelOpen}
      onOpenChange={(open) => {
        setControlPanelOpen(open);
        if (open) setLauncherOpen(false);
      }}
    >
      <DropdownMenuTrigger
        data-menubar-nav="control-panel"
        aria-label={_("Control panel and Notifications")}
        data-control-panel-trigger
        onWheel={(e) => {
          if (e.deltaY === 0) return;
          e.preventDefault();
          const step = e.deltaY < 0 ? 5 : -5;
          const next = Math.max(0, Math.min(settings.soundOverAmplification ? 150 : 100, settings.volume + step));
          updateSettings({ volume: next, muted: next === 0 });
        }}
        className="flex h-full shrink-0 cursor-default items-center gap-2 rounded-ui-control px-2 text-ui-body font-normal outline-none select-none active:bg-black/14 data-popup-open:bg-black/12 focus-visible:bg-black/10 dark:active:bg-white/18 dark:data-popup-open:bg-white/15 dark:focus-visible:bg-white/12"
      >
        <StatusIcons />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        ref={controlPanelPopupRef}
        tabIndex={-1}
        initialFocus={controlPanelPopupRef}
        // Built once, then shown and hidden.
        keepMounted
        // At the screen's edge, right of the clock too.
        anchor={anchorRef}
        align="end"
        sideOffset={6}
        data-menu="control-panel"
        // The scroll container is padded so the panel and notification
        // shadows (same as menus) are not clipped by its overflow.
        className="-mr-[11px] w-[348px] max-w-[calc(100vw-8px)] overflow-x-hidden overflow-y-auto rounded-none border-0 bg-transparent! pt-0 pr-3 pb-8 pl-6 shadow-none! [backdrop-filter:none]! [-webkit-backdrop-filter:none]!"
      >
        <div data-slot="control-panel" className="rounded-ui-box p-3 shadow-ui-popover ui-material-menu">
          <ControlPanel open={controlPanelOpen} />
        </div>
        <FloatingNotifications open={controlPanelOpen} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
