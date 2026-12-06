/**
 * Whole-session main-thread stall log. Keeps the last frames or tasks that
 * blocked the thread (long animation frames where the engine has them, long
 * tasks otherwise), with where the time went: script, style and layout, or the
 * rest (paint, raster, composite). Shown in Console ▸ Infos ▸ Performance and
 * read from `window.__PILOTI_STALLS__()` in a scripted check. A frame over
 * `WARN_MS` is also logged once. Costs one observer callback per stall.
 */

export interface Stall {
  /** `performance.now()` when it started, in ms. */
  at: number;
  kind: "frame" | "task";
  duration: number;
  /** Time spent blocking input, as the engine reports it (frames only). */
  blocking: number;
  /** Script time inside the frame (frames only). */
  script: number;
  /** Style and layout time inside the frame (frames only). */
  layout: number;
  /** Biggest script's source, when the engine names one. */
  source?: string;
}

const KEEP = 50;
const WARN_MS = 300;

const stalls: Stall[] = [];
let started = false;

interface FrameTiming extends PerformanceEntry {
  blockingDuration?: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  scripts?: { duration: number; sourceURL?: string; invoker?: string }[];
}

function add(stall: Stall): void {
  stalls.push(stall);
  if (stalls.length > KEEP) stalls.shift();
  if (stall.duration >= WARN_MS) {
    console.warn(
      `[piloti:stall] ${Math.round(stall.duration)}ms ${stall.kind}` +
        ` (script ${Math.round(stall.script)}ms, layout ${Math.round(stall.layout)}ms)` +
        (stall.source ? ` ${stall.source}` : ""),
    );
  }
}

function fromFrame(entry: FrameTiming): Stall {
  const scripts = entry.scripts ?? [];
  const script = scripts.reduce((sum, s) => sum + s.duration, 0);
  const top = [...scripts].sort((a, b) => b.duration - a.duration)[0];
  const layoutStart = entry.styleAndLayoutStart ?? 0;
  const end = entry.startTime + entry.duration;
  return {
    at: entry.startTime,
    kind: "frame",
    duration: entry.duration,
    blocking: entry.blockingDuration ?? 0,
    script,
    layout: layoutStart > 0 ? Math.max(0, end - layoutStart) : 0,
    source: top ? (top.sourceURL || top.invoker) : undefined,
  };
}

/** Starts the observers once. Safe where the engine has no such entry type. */
export function startStallMonitor(): void {
  if (started || typeof PerformanceObserver === "undefined") return;
  started = true;
  const supported = PerformanceObserver.supportedEntryTypes ?? [];
  const watch = (type: string, handle: (entry: PerformanceEntry) => void) => {
    if (!supported.includes(type)) return false;
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(handle)).observe({ type, buffered: true });
      return true;
    } catch {
      return false;
    }
  };
  // Frames name the cause; long tasks only when frames are not available.
  const frames = watch("long-animation-frame", (e) => add(fromFrame(e as FrameTiming)));
  if (!frames) {
    watch("longtask", (e) =>
      add({ at: e.startTime, kind: "task", duration: e.duration, blocking: e.duration, script: 0, layout: 0 }),
    );
  }
}

export function getStalls(): Stall[] {
  return [...stalls];
}

export function clearStalls(): void {
  stalls.length = 0;
}

if (typeof window !== "undefined") {
  (window as unknown as { __PILOTI_STALLS__?: () => Stall[] }).__PILOTI_STALLS__ = getStalls;
}
