import * as React from "react";
import { SoundVolumeIcon } from "@/ui/components/elements/SoundVolumeIcon";
import { Slider } from "@/ui/components/ui/slider";
import { _ } from "@/core/util/i18n";

/** Levels of what is playing, by id, 0 to 1: told to whoever draws one, outside React. */
export type LevelSource = (id: string, onLevel: (level: number) => void) => () => void;

/** How often a volume being dragged is sent. */
const SEND_EVERY_MS = 60;
/** How long a let-go value is kept, while the sound server still tells the old one. */
const SETTLE_MS = 600;

const first = (v: number | readonly number[]) => (typeof v === "number" ? v : v[0]!);

/** Calls `send` at most every `SEND_EVERY_MS`, always with the last value. */
function useThrottled(send: (value: number) => void) {
  const latest = React.useRef(send);
  latest.current = send;
  const state = React.useRef<{ timer?: number; value?: number }>({});
  React.useEffect(() => () => window.clearTimeout(state.current.timer), []);
  return React.useCallback((value: number) => {
    const s = state.current;
    if (s.timer !== undefined) {
      s.value = value;
      return;
    }
    latest.current(value);
    const next = () => {
      s.timer = undefined;
      if (s.value === undefined) return;
      latest.current(s.value);
      s.value = undefined;
      s.timer = window.setTimeout(next, SEND_EVERY_MS);
    };
    s.timer = window.setTimeout(next, SEND_EVERY_MS);
  }, []);
}

/** The bar under a slider; drawn straight on the element, as levels come many times a second. */
function LevelMeter({ id, source }: { id: string; source: LevelSource }) {
  const bar = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(
    () =>
      source(id, (level) => {
        // A cubic scale, as volumes have: quiet sounds still show.
        if (bar.current) bar.current.style.width = `${Math.cbrt(Math.min(1, Math.max(0, level))) * 100}%`;
      }),
    [id, source],
  );
  return (
    <div aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
      <div ref={bar} className="h-full w-0 rounded-full bg-ui-accent/70 transition-[width] duration-75" />
    </div>
  );
}

/** A mute button, a volume slider that applies as it moves, and its level. */
export function VolumeControl({
  label,
  value,
  max,
  muted,
  disabled,
  onChange,
  onCommit,
  onMute,
  level,
}: {
  label: string;
  value: number;
  max: number;
  muted?: boolean;
  disabled?: boolean;
  /** While it moves. */
  onChange?: (value: number) => void;
  /** When it is let go. */
  onCommit?: (value: number) => void;
  onMute?: (muted: boolean) => void;
  level?: { id: string; source: LevelSource };
}) {
  const [held, setHeld] = React.useState<number>();
  const settle = React.useRef<number | undefined>(undefined);
  React.useEffect(() => () => window.clearTimeout(settle.current), []);
  const send = useThrottled((next) => onChange?.(next));
  const shown = Math.min(max, held ?? value);
  const off = disabled || muted;
  return (
    <div className="flex items-center gap-2">
      {onMute && (
        <button
          type="button"
          aria-label={muted ? _("Unmute") : _("Mute")}
          title={muted ? _("Unmute") : _("Mute")}
          aria-pressed={Boolean(muted)}
          onClick={() => onMute(!muted)}
          className="flex size-7 shrink-0 cursor-default items-center justify-center rounded-full text-ui-label active:bg-black/10 aria-pressed:text-ui-label-tertiary dark:active:bg-white/15"
        >
          <SoundVolumeIcon volume={shown} muted={muted} className="size-4" />
        </button>
      )}
      <div className="flex w-40 flex-col gap-1">
        <Slider
          aria-label={label}
          disabled={off}
          min={0}
          max={max}
          mark={max > 100 ? 100 : undefined}
          step={1}
          value={[shown]}
          onValueChange={(v) => {
            window.clearTimeout(settle.current);
            setHeld(first(v));
            send(first(v));
          }}
          onValueCommitted={(v) => {
            send(first(v));
            onCommit?.(first(v));
            settle.current = window.setTimeout(() => setHeld(undefined), SETTLE_MS);
          }}
        />
        {level && <LevelMeter id={level.id} source={level.source} />}
      </div>
      {/* Wide enough for three figures, so the slider stays put. */}
      <span className="w-12 text-right text-ui-small tabular-nums text-ui-label-secondary">{`${shown} %`}</span>
    </div>
  );
}
