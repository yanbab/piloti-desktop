import * as React from "react";
import { fittingMenus } from "@/core/windows/menu-overflow";

/** The bar's entries that are one of the app's menus, and the "»" button. */
export const BAR_SECTION_ATTRIBUTE = "data-bar-section";
export const BAR_OVERFLOW_ATTRIBUTE = "data-bar-overflow";
// "»" before it is drawn.
const OVERFLOW_WIDTH = 28;

/**
 * How many of `titles` the bar shows. All are drawn once when they change, to
 * be measured before anything is painted; their widths then serve every resize.
 */
export function useMenuOverflow(barRef: React.RefObject<HTMLElement | null>, titles: readonly string[]): number {
  const key = titles.join("\n");
  const [fit, setFit] = React.useState<{ key: string; count: number }>({ key: "", count: 0 });
  const widths = React.useRef<{ key: string; list: number[] }>({ key: "", list: [] });

  const measure = React.useCallback(() => {
    const bar = barRef.current;
    if (!bar) return;
    const entries = [...bar.children].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && getComputedStyle(el).position !== "absolute",
    );
    const sections = entries.filter((el) => el.hasAttribute(BAR_SECTION_ATTRIBUTE));
    if (sections.length === titles.length) {
      widths.current = { key, list: sections.map((el) => el.offsetWidth) };
    }
    if (widths.current.key !== key) return;
    const gap = Number.parseFloat(getComputedStyle(bar).columnGap) || 0;
    const overflow = entries.find((el) => el.hasAttribute(BAR_OVERFLOW_ATTRIBUTE));
    const others = entries
      .filter((el) => el !== overflow && !el.hasAttribute(BAR_SECTION_ATTRIBUTE) && el.offsetWidth > 1)
      .reduce((sum, el) => sum + el.offsetWidth + gap, 0);
    const count = fittingMenus({
      available: bar.clientWidth,
      others,
      widths: widths.current.list,
      overflowWidth: overflow?.offsetWidth || OVERFLOW_WIDTH,
      gap,
    });
    setFit((prev) => (prev.key === key && prev.count === count ? prev : { key, count }));
  }, [barRef, key, titles.length]);

  // After every render: the bar's other menus come and go with the app.
  React.useLayoutEffect(measure);

  React.useEffect(() => {
    const bar = barRef.current;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [barRef, measure]);

  return fit.key === key ? fit.count : titles.length;
}
