/** The menu bar's status icons and clock: they open the control panel and the notifications. */
import * as React from "react";
import { formatClock } from "@/core/system/clock";
import { dateLocale } from "@/core/system/date-locale";
import { _ } from "@/core/util/i18n";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/ui/components/ui/dropdown-menu";
import { useDesktopSettings, useUpdateSettings, useWindowActions, useWindowManagerSelector } from "@/ui/context/DesktopStateContext";
import { useNow } from "@/ui/hooks/use-now";
import { ControlPanel, FloatingNotifications } from "./ControlPanel";
import { StatusIcons } from "./StatusIcons";

export function ControlPanelButton() {
  const controlPanelOpen = useWindowManagerSelector((wm) => wm.controlPanelOpen);
  const { setLauncherOpen, setControlPanelOpen } = useWindowActions();
  const settings = useDesktopSettings([
    "clock24Hour",
    "clockShowDate",
    "clockShowDay",
    "clockShowSeconds",
    "soundOverAmplification",
    "volume",
  ]);
  const updateSettings = useUpdateSettings();
  const controlPanelPopupRef = React.useRef<HTMLDivElement | null>(null);
  const { now, timeZone } = useNow(settings.clockShowSeconds);
  const locale = dateLocale();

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
        data-back-keep
        data-control-panel-trigger
        onWheel={(e) => {
          if (e.deltaY === 0) return;
          e.preventDefault();
          const step = e.deltaY < 0 ? 5 : -5;
          const next = Math.max(0, Math.min(settings.soundOverAmplification ? 150 : 100, settings.volume + step));
          updateSettings({ volume: next, muted: next === 0 });
        }}
        className="flex h-full shrink-0 cursor-default items-center gap-3.5 rounded-none rounded-l-ui-control pr-3 pl-2 text-ui-body font-normal tracking-tight whitespace-nowrap tabular-nums outline-none select-none active:bg-black/14 data-popup-open:bg-black/12 focus-visible:bg-black/10 dark:active:bg-white/18 dark:data-popup-open:bg-white/15 dark:focus-visible:bg-white/12"
      >
        <StatusIcons />
        <span>
          {formatClock(now, locale, {
            hour24: settings.clock24Hour,
            seconds: settings.clockShowSeconds,
            weekday: settings.clockShowDay,
            date: settings.clockShowDate,
            timeZone,
          })}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        ref={controlPanelPopupRef}
        tabIndex={-1}
        initialFocus={controlPanelPopupRef}
        // Built once, then shown and hidden.
        keepMounted
        align="end"
        sideOffset={6}
        data-menu="control-panel"
        // The scroll container is padded so the panel and notification
        // shadows (same as menus) are not clipped by its overflow. It scrolls as
        // one, without a scrollbar: one appearing would shift everything.
        className="-mr-[11px] [scrollbar-width:none] w-87 max-w-[calc(100vw-8px)] overflow-x-hidden overflow-y-auto rounded-none border-0 bg-transparent! pt-0 pr-3 pb-8 pl-6 shadow-none! [backdrop-filter:none]! [-webkit-backdrop-filter:none]!"
      >
        <div data-slot="control-panel" className="rounded-ui-box p-3 shadow-ui-popover ui-material-menu">
          <ControlPanel open={controlPanelOpen} />
        </div>
        <FloatingNotifications open={controlPanelOpen} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
