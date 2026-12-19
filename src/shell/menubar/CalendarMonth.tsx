import * as React from "react";
// Not the themed symbols: those two are an arrow and a triangle.
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import {
  addMonths,
  dayAt,
  firstWeekday,
  formatDay,
  monthWeeks,
  moveDay,
  sameDay,
  sameMonth,
  type CalendarDay,
} from "@/core/system/calendar";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { Button } from "@/ui/components/ui/button";

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * One month, with a day selected: arrows move it by day and week, Page Up and
 * Down by month (with Shift, by year), Home and End in its week, T to today.
 */
export function CalendarMonth({
  now,
  timeZone,
  locale,
  initialFocusRef,
  action,
}: {
  now: Date;
  timeZone?: string;
  locale: string;
  /** The selected day's button. */
  initialFocusRef: React.RefObject<HTMLButtonElement | null>;
  /** At the right of the month. */
  action?: React.ReactNode;
}) {
  const today = dayAt(now, timeZone);
  const [selected, setSelected] = React.useState<CalendarDay>(today);
  const firstDay = React.useMemo(() => firstWeekday(locale), [locale]);
  const weeks = monthWeeks(selected, firstDay);
  const titleId = React.useId();
  // The keys moved the day: the keyboard goes with it.
  const follow = React.useRef(false);
  React.useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    initialFocusRef.current?.focus({ preventScroll: true });
  });

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const next = e.key.toLowerCase() === "t" ? today : moveDay(selected, e, firstDay);
    if (!next) return;
    e.preventDefault();
    follow.current = true;
    setSelected(next);
  };

  return (
    <div>
      <div className="flex items-center">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={_("Previous month")}
          title={_("Previous month")}
          onClick={() => setSelected(addMonths(selected, -1))}
        >
          <ChevronLeftIcon className="size-4" />
        </Button>
        {/* As wide for every month: the arrows stay under the pointer. */}
        <span id={titleId} className="w-32 truncate text-center text-ui-body font-semibold">
          {sentence(formatDay(selected, locale, { month: "long", year: "numeric" }))}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={_("Next month")}
          title={_("Next month")}
          onClick={() => setSelected(addMonths(selected, 1))}
        >
          <ChevronRightIcon className="size-4" />
        </Button>
        <span className="ml-auto flex">{action}</span>
      </div>
      <div role="grid" aria-labelledby={titleId} onKeyDown={onKeyDown} className="mt-1 flex flex-col gap-0.5 text-center text-ui-body">
        <div role="row" className="grid grid-cols-7 gap-0.5">
          {weeks[0]!.map((day) => (
            <span
              key={day.day}
              role="columnheader"
              aria-label={formatDay(day, locale, { weekday: "long" })}
              className="text-ui-small text-ui-label-secondary"
            >
              {formatDay(day, locale, { weekday: "short" }).replace(/\.$/, "")}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div role="row" key={`${week[0]!.month}-${week[0]!.day}`} className="grid grid-cols-7 gap-0.5">
            {week.map((day) => {
              const isSelected = sameDay(day, selected);
              const isToday = sameDay(day, today);
              return (
                <button
                  key={day.day}
                  ref={isSelected ? initialFocusRef : undefined}
                  type="button"
                  role="gridcell"
                  tabIndex={isSelected ? 0 : -1}
                  aria-selected={isSelected}
                  aria-current={isToday ? "date" : undefined}
                  aria-label={formatDay(day, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                  onClick={() => setSelected(day)}
                  className={cn(
                    // A sidebar item: same corners, type and selection.
                    "flex h-6 cursor-default items-center justify-center rounded-ui-control tabular-nums outline-none focus-visible:ui-focus-ring",
                    !sameMonth(day, selected) && "text-ui-label-tertiary",
                    isToday
                      ? "bg-ui-accent font-medium text-white"
                      : isSelected
                        ? "bg-ui-fill-primary font-medium"
                        : "active:bg-ui-fill-primary",
                  )}
                >
                  {day.day}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
