/**
 * Whole-session main-thread stall log. Keeps the last frames or tasks that
 * blocked the thread (long animation frames where the engine has them, long
 * tasks otherwise), with where the time went: the main thread (our scripts,
 * style, layout, paint) or waiting for the rest (raster, composite, GPU). The
 * engine names no script on `domicile://` pages: there, no `source` does not
 * mean rendering, only a small `busy` does. Shown in Console ▸ Infos ▸ Performance and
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
  /** Main-thread work inside it, from the long tasks (50 ms and more). */
  busy: number;
  /** Script time inside the frame, where the engine names scripts. */
  script: number;
  /** Style and layout time inside the frame (frames only). */
  layout: number;
  /** Biggest script's source, when the engine names one (none for pure rendering). */
  source?: string;
  /** The input just before it (`click window-titlebar`), up to `CAUSE_WINDOW_MS` earlier. */
  cause?: string;
  /** Elements in the page and windows open when it was noticed. */
  dom: number;
  windows: number;
}

const KEEP = 50;
const WARN_MS = 300;
/** An input this close before a stall is named as its likely cause. */
const CAUSE_WINDOW_MS = 1500;

const stalls: Stall[] = [];
/** The last long tasks: a frame's entry does not say how much of it was work. */
const tasks: { at: number; duration: number }[] = [];
const KEEP_TASKS = 200;
/** A frame and its tasks are reported apart: the log waits for both. */
const LOG_DELAY_MS = 250;

/** How much of the time from `at` on, for `duration`, the tasks took. */
export function busyTime(
  { at, duration }: { at: number; duration: number },
  among: readonly { at: number; duration: number }[],
): number {
  return among.reduce(
    (sum, t) => sum + Math.max(0, Math.min(at + duration, t.at + t.duration) - Math.max(at, t.at)),
    0,
  );
}

const withBusy = (stall: Stall): Stall =>
  stall.kind === "frame" ? { ...stall, busy: Math.max(stall.script, busyTime(stall, tasks)) } : stall;
let started = false;

interface FrameTiming extends PerformanceEntry {
  blockingDuration?: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  scripts?: { duration: number; sourceURL?: string; invoker?: string }[];
}

/** The latest input (kind, nearest `data-slot`, time): what the user did before a stall. */
let lastInput: { what: string; at: number } | null = null;

function describeTarget(target: EventTarget | null): string {
  const el = target instanceof Element ? target.closest("[data-slot]") : null;
  return el?.getAttribute("data-slot") ?? (target instanceof Element ? target.tagName.toLowerCase() : "?");
}

function trackInput(): void {
  for (const type of ["pointerdown", "keydown", "wheel"] as const) {
    window.addEventListener(
      type,
      (event) => {
        lastInput = { what: `${type} ${describeTarget(event.target)}`, at: event.timeStamp };
      },
      { capture: true, passive: true },
    );
  }
}

function pageSize(): { dom: number; windows: number } {
  if (typeof document === "undefined") return { dom: 0, windows: 0 };
  return {
    dom: document.getElementsByTagName("*").length,
    windows: document.querySelectorAll('[data-slot="window"]').length,
  };
}

function causeOf(start: number): string | undefined {
  if (!lastInput || start < lastInput.at || start - lastInput.at > CAUSE_WINDOW_MS) return undefined;
  return `${lastInput.what} (${Math.round(start - lastInput.at)} ms before)`;
}

function add(stall: Stall): void {
  stalls.push(stall);
  if (stalls.length > KEEP) stalls.shift();
  if (stall.duration < WARN_MS) return;
  setTimeout(() => {
    const { busy } = withBusy(stall);
    console.warn(
      `[piloti:stall] ${Math.round(stall.duration)}ms ${stall.kind}` +
        ` (main thread ${Math.round(busy)}ms, layout ${Math.round(stall.layout)}ms)` +
        (stall.source ? ` ${stall.source}` : "") +
        (stall.cause ? ` after ${stall.cause}` : "") +
        ` [${stall.dom} elements, ${stall.windows} windows]`,
    );
  }, LOG_DELAY_MS);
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
    busy: 0, // `withBusy`, once its tasks are in
    script,
    layout: layoutStart > 0 ? Math.max(0, end - layoutStart) : 0,
    source: top ? (top.sourceURL || top.invoker) : undefined,
    cause: causeOf(entry.startTime),
    ...pageSize(),
  };
}

/** Starts the observers once. Safe where the engine has no such entry type. */
export function startStallMonitor(): void {
  if (started || typeof PerformanceObserver === "undefined") return;
  started = true;
  trackInput();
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
  // Frames are the stalls where there are some; long tasks then say how busy they were.
  const frames = watch("long-animation-frame", (e) => add(fromFrame(e as FrameTiming)));
  if (frames) {
    watch("longtask", (e) => {
      tasks.push({ at: e.startTime, duration: e.duration });
      if (tasks.length > KEEP_TASKS) tasks.shift();
    });
  } else {
    watch("longtask", (e) =>
      add({
        at: e.startTime,
        kind: "task",
        duration: e.duration,
        blocking: e.duration,
        busy: e.duration,
        script: 0,
        layout: 0,
        cause: causeOf(e.startTime),
        ...pageSize(),
      }),
    );
  }
}

export function getStalls(): Stall[] {
  return stalls.map(withBusy);
}

export function clearStalls(): void {
  stalls.length = 0;
}

if (typeof window !== "undefined") {
  (window as unknown as { __PILOTI_STALLS__?: () => Stall[] }).__PILOTI_STALLS__ = getStalls;
}
