/**
 * piloti-fx: every curve and duration the shell animates with, in one place.
 *
 * Code takes them from here (`fxTransition`, `FX_EASE`, `FX_DURATION`); CSS
 * and Tailwind classes use the same values as `--fx-*` variables
 * (`ui/fx/fx.css`, kept equal by `tests/unit/fx-motion.test.ts`).
 *
 * Reduced motion: `globals.css` shortens every transition and animation, so
 * nothing here needs its own check, except Web Animations (`element.animate`),
 * which callers skip themselves.
 */

export const FX_EASE = {
  /** Calm deceleration: things coming to rest (drops, panels, Overview). */
  settle: "cubic-bezier(0.22, 1, 0.36, 1)",
  /** Springy overshoot: neighbours sliding aside, a ghost lifting. */
  spring: "cubic-bezier(0.34, 1.45, 0.5, 1)",
  /** Softer spring: a drag ghost flying back. */
  flyBack: "cubic-bezier(0.34, 1.35, 0.5, 1)",
  /** Fading in or out: windows, menus, dialogs, tooltips. */
  fade: "cubic-bezier(0, 0, 0.2, 1)",
  /** The genie minimize: slow start, fast funnel. */
  genie: "cubic-bezier(0.4, 0, 0.9, 0.8)",
  /** The Dock tile bouncing while an app starts. */
  bounce: "cubic-bezier(0.28, 0.84, 0.42, 1)",
  /** A wrong password shaking the field. */
  shake: "cubic-bezier(0.36, 0.07, 0.19, 0.97)",
  /** Standard UI control transitions (inputs, checkboxes, switches, rows). */
  standard: "cubic-bezier(0.4, 0, 0.2, 1)",
} as const;

const BASE_DURATION = {
  /** Fading in or out: windows, menus, dialogs, tooltips (`FX_EASE.fade`). */
  fade: 150,
  /** Small changes: a size, a highlight. */
  quick: 200,
  /** A folder icon opening its flap. */
  folderOpen: 220,
  /** A window flying out of its Dock tile or launcher icon. */
  open: 240,
  /** Sliding to another workspace. */
  workspaceSwitch: 260,
  /** Overview in and out, workspace moves. */
  overview: 350,
  /** Edge panels sliding in and out (`ui/fx/slide.ts`). */
  slide: 350,
  /**
   * A window scaling to a new place, on `FX_EASE.settle`: floating (Picture
   * in Picture), minimize and restore with the scale effect, maximize.
   */
  scale: 350,
  shake: 420,
  genie: 560,
} as const;

export type FxDurationName = keyof typeof BASE_DURATION;

let speed = 1;

/** The animation speed from the settings: 2 is twice as fast. */
export function fxSpeed(): number {
  return speed;
}

/** `ms` at the current animation speed, for timings outside `FX_DURATION`. */
export function fxScaled(ms: number): number {
  return Math.round(ms / speed);
}

/**
 * Durations in ms at the current animation speed. Read them when the
 * animation starts, not into a constant at load, so the speed setting applies.
 */
export const FX_DURATION = Object.defineProperties(
  {} as Record<FxDurationName, number>,
  Object.fromEntries(
    Object.entries(BASE_DURATION).map(([name, ms]) => [
      name,
      { enumerable: true, get: () => fxScaled(ms) },
    ]),
  ),
) as Readonly<Record<FxDurationName, number>>;

const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

/**
 * Sets the animation speed (settings ▸ Appearance), for code through
 * `FX_DURATION` and for CSS through the `--fx-duration-*` variables on `root`.
 */
export function setFxSpeed(value: number, root?: HTMLElement): void {
  speed = Number.isFinite(value) && value > 0 ? Math.min(MAX_SPEED, Math.max(MIN_SPEED, value)) : 1;
  if (!root) return;
  for (const [name, ms] of Object.entries(BASE_DURATION)) {
    const property = `--fx-duration-${kebab(name)}`;
    if (speed === 1) root.style.removeProperty(property);
    else root.style.setProperty(property, `${fxScaled(ms)}ms`);
  }
}

export type FxEase = keyof typeof FX_EASE;

/** A CSS `transition` value: each property for `duration` ms on `ease`. */
export function fxTransition(duration: number, ease: FxEase, ...properties: string[]): string {
  return (properties.length ? properties : ["transform"])
    .map((property) => `${property} ${duration}ms ${FX_EASE[ease]}`)
    .join(", ");
}

/** The `--fx-*` CSS variables at normal speed, as `fx.css` declares them. */
export function fxCssVariables(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, value] of Object.entries(FX_EASE)) vars[`--fx-ease-${kebab(name)}`] = value;
  for (const [name, value] of Object.entries(BASE_DURATION)) vars[`--fx-duration-${kebab(name)}`] = `${value}ms`;
  return vars;
}

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}
