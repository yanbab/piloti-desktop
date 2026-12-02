import * as React from "react";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

export interface LogViewRow {
  id: number;
  time: string;
  level: "debug" | "info" | "warn" | "error";
  category: string;
  message: string;
  /** How long it took, when it is an operation. */
  ms?: number;
}

const LEVEL_CLASS: Record<LogViewRow["level"], string> = {
  debug: "text-ui-label-tertiary",
  info: "text-ui-label",
  warn: "text-ui-orange",
  error: "text-ui-red",
};

/**
 * A log: one line per row, monospaced, following the newest line while the
 * reader is at the bottom (scrolling up stops it, until they come back).
 */
export function LogView({ rows, empty }: { rows: readonly LogViewRow[]; empty: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const following = React.useRef(true);
  const onScroll = () => {
    const el = ref.current;
    if (el) following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [rows]);
  return (
    <div
      ref={ref}
      onScroll={onScroll}
      data-slot="log-view"
      className="min-h-0 flex-1 select-text overflow-auto bg-ui-window p-2 font-mono text-ui-small leading-5"
    >
      {rows.length === 0 && <p className="p-2 text-ui-label-tertiary">{empty}</p>}
      {rows.map((row) => (
        <div key={row.id} className={cn("flex gap-2 whitespace-pre-wrap break-all", LEVEL_CLASS[row.level])}>
          <span className="shrink-0 text-ui-label-tertiary">{row.time}</span>
          <span className="w-14 shrink-0 text-ui-label-secondary">{row.category}</span>
          <span className="min-w-0 flex-1">{row.message}</span>
          {row.ms !== undefined && <span className="shrink-0 text-ui-label-tertiary">{row.ms} ms</span>}
        </div>
      ))}
    </div>
  );
}

/** Chips, several on at once; the click says how (see `chipSelection`). */
export function ChipToggles<T extends string>({
  options,
  active,
  onToggle,
}: {
  options: readonly { id: T; label: string }[];
  active: ReadonlySet<T>;
  onToggle: (id: T, event: React.MouseEvent) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={active.has(o.id)}
          onClick={(event) => onToggle(o.id, event)}
          title={_("Click: only this. Ctrl+click: all but this. Shift+click: add or remove.")}
          className={cn(
            "rounded-full px-2 py-0.5 text-ui-small outline-none",
            active.has(o.id) ? "bg-ui-accent text-white" : "bg-ui-fill-primary text-ui-label-secondary",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
