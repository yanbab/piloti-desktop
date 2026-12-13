import * as React from "react";
import { formatClock } from "@/core/system/clock";
import { dateLocale } from "@/core/system/date-locale";
import { _ } from "@/core/util/i18n";
import { MENU_ITEM_CLASS, MENU_SEPARATOR_CLASS } from "@/ui/components/ui/menu-styles";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/components/ui/popover";
import { useDesktopSettings, useWindowActions } from "@/ui/context/DesktopStateContext";
import { useNow } from "@/ui/hooks/use-now";
import { CalendarMonth } from "./CalendarMonth";

/** The menu bar's clock; the calendar opens under it. */
export function ClockMenu({ ref }: { ref?: React.Ref<HTMLButtonElement> }) {
  const settings = useDesktopSettings(["clock24Hour", "clockShowDate", "clockShowDay", "clockShowSeconds"]);
  const { launchApp } = useWindowActions();
  const { now, timeZone } = useNow(settings.clockShowSeconds);
  const [open, setOpen] = React.useState(false);
  const openedAt = React.useRef(0);
  const todayRef = React.useRef<HTMLButtonElement | null>(null);
  const locale = dateLocale();

  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        // Opened while another menu of the bar was: that one gives the focus back to its title.
        if (!next && details?.reason === "focus-out" && performance.now() - openedAt.current < 500) {
          requestAnimationFrame(() => todayRef.current?.focus({ preventScroll: true }));
          return;
        }
        if (next) openedAt.current = performance.now();
        setOpen(next);
      }}
    >
      <PopoverTrigger
        ref={ref}
        data-menubar-nav="clock"
        // The time is its name; the title says what it opens.
        title={_("Calendar")}
        className="flex h-full shrink-0 cursor-default items-center rounded-none rounded-l-ui-control pr-3 pl-2 text-ui-body font-normal tracking-tight whitespace-nowrap tabular-nums outline-none select-none active:bg-black/14 data-popup-open:bg-black/12 focus-visible:bg-black/10 dark:active:bg-white/18 dark:data-popup-open:bg-white/15 dark:focus-visible:bg-white/12"
      >
        {formatClock(now, locale, {
          hour24: settings.clock24Hour,
          seconds: settings.clockShowSeconds,
          weekday: settings.clockShowDay,
          date: settings.clockShowDate,
          timeZone,
        })}
      </PopoverTrigger>
      <PopoverContent
        arrow={false}
        align="end"
        // 6px from the screen's edge, like the Launcher.
        alignOffset={5}
        sideOffset={6}
        initialFocus={todayRef}
        data-menu="clock"
        aria-label={_("Calendar")}
        className="mr-px w-[272px] p-0"
      >
        <CalendarMonth now={now} timeZone={timeZone} locale={locale} initialFocusRef={todayRef} />
        <div className="px-1.5 pb-1.5">
          <div className={MENU_SEPARATOR_CLASS} />
          <button
            type="button"
            className={`${MENU_ITEM_CLASS} w-full hover:bg-ui-menu-highlight focus-visible:bg-ui-menu-highlight`}
            onClick={() => {
              setOpen(false);
              launchApp("settings", { payload: "datetime" });
            }}
          >
            {_("Date & Time Settings…")}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
