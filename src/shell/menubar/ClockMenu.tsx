import * as React from "react";
import { formatClock } from "@/core/system/clock";
import { dateLocale } from "@/core/system/date-locale";
import { _ } from "@/core/util/i18n";
import { useDesktopSettings, useWindowActions, useWindowManagerSelector } from "@/ui/context/DesktopStateContext";
import { useNow } from "@/ui/hooks/use-now";

/** The menu bar's clock; clicking toggles the control panel (with the calendar). */
export function ClockMenu({ ref }: { ref?: React.Ref<HTMLButtonElement> }) {
  const settings = useDesktopSettings(["clock24Hour", "clockShowDate", "clockShowDay", "clockShowSeconds"]);
  const controlPanelOpen = useWindowManagerSelector((wm) => wm.controlPanelOpen);
  const { setControlPanelOpen, setLauncherOpen } = useWindowActions();
  const { now, timeZone } = useNow(settings.clockShowSeconds);
  const locale = dateLocale();

  return (
    <button
      ref={ref}
      type="button"
      data-menubar-nav="clock"
      aria-expanded={controlPanelOpen}
      title={_("Control panel and Notifications")}
      onClick={() => {
        const next = !controlPanelOpen;
        setControlPanelOpen(next);
        if (next) setLauncherOpen(false);
      }}
      className="flex h-full shrink-0 cursor-default items-center rounded-none rounded-l-ui-control pr-3 pl-2 text-ui-body font-normal tracking-tight whitespace-nowrap tabular-nums outline-none select-none active:bg-black/14 aria-expanded:bg-black/12 focus-visible:bg-black/10 dark:active:bg-white/18 dark:aria-expanded:bg-white/15 dark:focus-visible:bg-white/12"
    >
      {formatClock(now, locale, {
        hour24: settings.clock24Hour,
        seconds: settings.clockShowSeconds,
        weekday: settings.clockShowDay,
        date: settings.clockShowDate,
        timeZone,
      })}
    </button>
  );
}
