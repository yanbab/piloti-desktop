import * as React from "react";
import { cn } from "@/core/util/utils";

/** Colours of a part: `primary` for the main one, `soft` beside it, `warm` for what is compressed, `faint` for what can be dropped. */
export type StackedBarTone = "primary" | "soft" | "warm" | "warm-soft" | "faint"
  | "red" | "orange" | "yellow" | "green" | "teal" | "purple" | "pink" | "gray";

export interface StackedBarPart {
  label: string;
  value: number;
  tone: StackedBarTone;
  /** Said on hover, after the label and the text of `format(value)`. */
  note?: string;
}

const TONE: Record<StackedBarTone, string> = {
  primary: "bg-ui-accent",
  soft: "bg-ui-accent/50",
  warm: "bg-ui-orange",
  "warm-soft": "bg-ui-orange/60",
  faint: "bg-black/15 dark:bg-white/20",
  red: "bg-red-500",
  orange: "bg-orange-400",
  yellow: "bg-yellow-400",
  green: "bg-green-500",
  teal: "bg-teal-400",
  purple: "bg-purple-500",
  pink: "bg-pink-400",
  gray: "bg-neutral-400",
};

/** A bar cut in parts side by side, each with a tooltip. Empty parts take no room. */
export function StackedBar({
  parts,
  total,
  format,
  className,
}: {
  parts: StackedBarPart[];
  total: number;
  format: (value: number) => string;
  className?: string;
}) {
  return (
    <div className={cn("flex shrink-0 gap-px overflow-hidden rounded-full bg-black/8 dark:bg-white/10", className)}>
      {parts
        .filter((part) => total > 0 && part.value > 0)
        .map((part) => (
          <div
            key={part.label}
            title={`${part.label}: ${format(part.value)}${part.note ? `\n${part.note}` : ""}`}
            className={cn("h-full min-w-px", TONE[part.tone])}
            style={{ width: `${(part.value / total) * 100}%` }}
          />
        ))}
    </div>
  );
}

/** The parts' colours with their names. */
export function StackedBarLegend({ parts }: { parts: StackedBarPart[] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
      {parts
        .filter((part) => part.value > 0)
        .map((part) => (
          <span
            key={part.label}
            title={part.note}
            className="flex items-center gap-1 text-ui-caption tabular-nums text-ui-label-secondary"
          >
            <span className={cn("size-2 shrink-0 rounded-full", TONE[part.tone])} aria-hidden />
            {part.label}
          </span>
        ))}
    </div>
  );
}
