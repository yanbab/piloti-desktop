import * as React from "react";
import { ChevronDownIcon, ChevronUpIcon } from "@/ui/components/ui/symbols";
import {
  createSortedRowModel,
  rowSortingFeature,
  sortFn_basic,
  tableFeatures,
  useTable,
  type SortingState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "@/core/util/utils";

export interface DataTableColumn<T extends object> {
  id: string;
  label: string;
  /** A grid track: `"6rem"`, `"minmax(0, 1fr)"`. */
  width: string;
  align?: "left" | "right";
  /** What the column sorts by; without it, the column doesn't sort. */
  value?: (row: T) => string | number;
  cell: (row: T, expanded: boolean) => React.ReactNode;
}

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic },
});

/**
 * A virtualized table with sortable headers: only the rows on screen are
 * rendered, so it holds thousands. A click on a row expands it. With `follow`,
 * it stays on the last row while the reader is at the bottom.
 */
export function DataTable<T extends object>({
  columns,
  rows: data,
  rowKey,
  rowClassName,
  defaultSort,
  follow = false,
  empty,
}: {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  rowClassName?: (row: T) => string | undefined;
  defaultSort?: { by: string; dir: "asc" | "desc" };
  follow?: boolean;
  empty: string;
}) {
  const [sorting, setSorting] = React.useState<SortingState>(() =>
    defaultSort ? [{ id: defaultSort.by, desc: defaultSort.dir === "desc" }] : [],
  );
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(() => new Set());
  const defs = React.useMemo(
    () =>
      columns.map((c) => ({
        id: c.id,
        accessorFn: (row: T) => c.value?.(row) ?? "",
        sortFn: "basic" as const,
        enableSorting: c.value !== undefined,
      })),
    [columns],
  );
  const table = useTable({
    features,
    columns: defs,
    data: data as T[],
    getRowId: rowKey,
    state: { sorting },
    onSortingChange: setSorting,
  });
  const rows = table.getRowModel().rows;

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 22,
    getItemKey: (index) => rows[index]!.id,
    overscan: 12,
  });

  const following = React.useRef(follow);
  const onScroll = () => {
    const el = scrollRef.current;
    if (el) following.current = follow && el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };
  const total = virtualizer.getTotalSize();
  React.useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && follow && following.current) el.scrollTop = el.scrollHeight;
  }, [rows, total, follow]);

  const template = columns.map((c) => c.width).join(" ");
  const sortBy = (id: string) =>
    setSorting(([current]) => [{ id, desc: current?.id === id && !current.desc }]);

  const toggle = (id: string) => {
    // A selection being copied is not a click on the row.
    if (window.getSelection()?.toString()) return;
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      role="table"
      data-slot="data-table"
      className="min-h-0 flex-1 select-text overflow-auto bg-ui-window text-ui-small"
    >
      <div
        role="row"
        className="sticky top-0 z-10 grid border-b border-ui-separator bg-ui-window font-semibold text-ui-label-secondary select-none"
        style={{ gridTemplateColumns: template }}
      >
        {columns.map((c) => {
          const sort = sorting[0]?.id === c.id ? sorting[0] : undefined;
          const Arrow = sort?.desc ? ChevronDownIcon : ChevronUpIcon;
          return (
            <button
              key={c.id}
              type="button"
              role="columnheader"
              aria-sort={sort ? (sort.desc ? "descending" : "ascending") : undefined}
              disabled={!c.value}
              onClick={() => sortBy(c.id)}
              className={cn(
                "flex min-w-0 items-center gap-1 px-2 py-1 outline-none",
                c.align === "right" && "flex-row-reverse",
              )}
            >
              <span className="truncate">{c.label}</span>
              {sort && <Arrow className="size-3 shrink-0" />}
            </button>
          );
        })}
      </div>
      {rows.length === 0 && <p className="p-3 text-ui-label-tertiary">{empty}</p>}
      <div className="relative w-full" style={{ height: total }}>
        {virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index]!;
          const open = expanded.has(row.id);
          return (
            <div
              key={item.key}
              ref={virtualizer.measureElement}
              data-index={item.index}
              role="row"
              aria-expanded={open}
              onClick={() => toggle(row.id)}
              className={cn(
                "absolute top-0 left-0 grid w-full border-b border-ui-separator/40 leading-5 hover-fill:bg-black/4 dark:hover-fill:bg-white/5",
                rowClassName?.(row.original),
              )}
              style={{ gridTemplateColumns: template, transform: `translateY(${item.start}px)` }}
            >
              {columns.map((c) => (
                <div
                  key={c.id}
                  role="cell"
                  className={cn(
                    "min-w-0 px-2",
                    open ? "whitespace-pre-wrap break-all" : "truncate",
                    c.align === "right" && "text-right tabular-nums",
                  )}
                >
                  {c.cell(row.original, open)}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
