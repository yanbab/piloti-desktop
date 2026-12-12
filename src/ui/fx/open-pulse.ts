/** The press of an icon being opened: it shrinks and fades a little, in place. */
import { FX_DURATION, FX_EASE } from "@/ui/fx/motion";

export function pulseIcon(item: Element): void {
  const icon = item.querySelector("img, svg");
  if (!icon?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  icon.animate(
    [{ scale: "1", opacity: 1 }, { scale: "0.88", opacity: 0.6 }, { scale: "1", opacity: 1 }],
    { duration: FX_DURATION.fade * 1.5, easing: FX_EASE.standard },
  );
}
