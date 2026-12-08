import * as React from "react";
import { fittingMenus } from "@/core/windows/menu-overflow";

/** The bar's entries that are one of the app's menus, and the "»" button. */
export const BAR_SECTION_ATTRIBUTE = "data-bar-section";
export const BAR_OVERFLOW_ATTRIBUTE = "data-bar-overflow";
// "»" before it is drawn.
const OVERFLOW_WIDTH = 28;

/** Past this, a bar seen before is measured again, once its frame is out. */
const RECHECK_MS = 100;

/**
 * How many of `titles` the bar shows. A new set is all drawn once, to be
 * measured before anything is painted; a set seen before takes the same count
 * at once, so that switching windows forces no layout.
 */
export function useMenuOverflow(barRef: React.RefObject<HTMLElement | null>, titles: readonly string[]): number {
  const key = titles.join("\n");
  const [fit, setFit] = React.useState<{ key: string; count: number }>({ key: "", count: 0 });
  const widths = React.useRef(new Map<string, number[]>());
  const counts = React.useRef(new Map<string, number>());
  const known = `${key}\n${typeof window === "undefined" ? 0 : window.innerWidth}`;

  const measure = React.useCallback(() => {
    const bar = barRef.current;
    if (!bar) return;
    const entries = [...bar.children].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && getComputedStyle(el).position !== "absolute",
    );
    const sections = entries.filter((el) => el.hasAttribute(BAR_SECTION_ATTRIBUTE));
    if (sections.length === titles.length) {
      widths.current.set(key, sections.map((el) => el.offsetWidth));
    }
    const list = widths.current.get(key);
    if (!list) return;
    const gap = Number.parseFloat(getComputedStyle(bar).columnGap) || 0;
    const overflow = entries.find((el) => el.hasAttribute(BAR_OVERFLOW_ATTRIBUTE));
    const others = entries
      .filter((el) => el !== overflow && !el.hasAttribute(BAR_SECTION_ATTRIBUTE) && el.offsetWidth > 1)
      .reduce((sum, el) => sum + el.offsetWidth + gap, 0);
    const count = fittingMenus({
      available: bar.clientWidth,
      others,
      widths: list,
      overflowWidth: overflow?.offsetWidth || OVERFLOW_WIDTH,
      gap,
    });
    counts.current.set(known, count);
    setFit((prev) => (prev.key === key && prev.count === count ? prev : { key, count }));
  }, [barRef, key, known, titles.length]);

  // After every render: the bar's other menus come and go with the app.
  React.useLayoutEffect(() => {
    if (!counts.current.has(known)) {
      measure();
      return;
    }
    const timer = setTimeout(measure, RECHECK_MS);
    return () => clearTimeout(timer);
  });

  React.useEffect(() => {
    const bar = barRef.current;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [barRef, measure]);

  // `fit` may still be that of the app just left, or older than the cache.
  return counts.current.get(known) ?? (fit.key === key ? fit.count : titles.length);
}
