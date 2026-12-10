import * as React from "react";
import { CircleDotIcon } from "lucide-react";
import { HeaderButton } from "@/ui/components/elements/header-bar";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { DataTable, type DataTableColumn } from "@/ui/components/ui/data-table";

export interface LogViewRow {
  /** Unique among the rows; stays the same while the row does. */
  key: string;
  /** Milliseconds since 1970 (the newest one, for a group). */
  ts: number;
  level: "debug" | "info" | "warn" | "error";
  /** The service or category that wrote it. */
  source: string;
  message: string;
  /** How many times, when same messages are grouped. */
  count?: number;
  /** How long it took, when it is an operation. */
  ms?: number;
}

const LEVEL_CLASS: Record<LogViewRow["level"], string> = {
  debug: "text-ui-label-tertiary",
  info: "text-ui-label",
  warn: "text-ui-orange",
  error: "text-ui-red",
};

const time = (ts: number) => new Date(ts).toLocaleTimeString(undefined, { hour12: false });

/** A log as a table: time, source, message, and how often or how long. */
export function LogView({ rows, grouped = false, empty }: { rows: readonly LogViewRow[]; grouped?: boolean; empty: string }) {
  const columns = React.useMemo<DataTableColumn<LogViewRow>[]>(
    () => [
      {
        id: "time",
        label: _("Time"),
        width: "6rem",
        value: (r) => r.ts,
        cell: (r) => <span className="tabular-nums text-ui-label-tertiary">{time(r.ts)}</span>,
      },
      {
        id: "source",
        label: _("Service"),
        width: "8rem",
        value: (r) => r.source,
        cell: (r) => <span className="text-ui-label-secondary">{r.source}</span>,
      },
      {
        id: "message",
        label: _("Message"),
        width: "minmax(0, 1fr)",
        value: (r) => r.message,
        cell: (r) => <span className="font-mono">{r.message}</span>,
      },
      grouped
        ? {
            id: "count",
            label: _("Count"),
            width: "4.5rem",
            align: "right",
            value: (r) => r.count ?? 1,
            cell: (r) => ((r.count ?? 1) > 1 ? `×${r.count}` : ""),
          }
        : {
            id: "ms",
            label: _("Duration"),
            width: "5.5rem",
            align: "right",
            value: (r) => r.ms ?? -1,
            cell: (r) => (r.ms === undefined ? "" : `${r.ms} ms`),
          },
    ],
    [grouped],
  );
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(r) => r.key}
      rowClassName={(r) => LEVEL_CLASS[r.level]}
      defaultSort={{ by: "time", dir: "asc" }}
      follow
      empty={empty}
    />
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

/** The row of search and filters above a log. */
export function LogToolbar(props: Omit<React.ComponentProps<"div">, "className">) {
  return <div className="flex flex-wrap items-center gap-2 border-b border-ui-separator px-2 py-1" {...props} />;
}

/** A header toggle for recording more: red while it records. */
export function RecordButton({ recording, label, onClick }: { recording: boolean; label: string; onClick: () => void }) {
  return (
    <HeaderButton
      icon={CircleDotIcon}
      label={label}
      aria-pressed={recording}
      className={recording ? "text-ui-red" : undefined}
      onClick={onClick}
    />
  );
}
