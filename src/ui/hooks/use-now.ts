import * as React from "react";
import { clockNow, clockShift, subscribeClock, untilNextTick } from "@/core/system/clock";

/** The time shown, drawn again at each minute (or second), and the zone it is in. */
export function useNow(seconds = false): { now: Date; timeZone: string | undefined } {
  const [now, setNow] = React.useState(clockNow);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      clearTimeout(timer);
      const at = clockNow();
      setNow(at);
      timer = setTimeout(tick, untilNextTick(at, seconds));
    };
    tick();
    // After sleep or in a hidden tab, timers drift or pause.
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    const unsubscribe = subscribeClock(tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
    };
  }, [seconds]);
  return { now, timeZone: clockShift().timeZone };
}
