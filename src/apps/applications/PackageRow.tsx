/** Rows of packages, whatever their source, and the list that draws only those in view. */
import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { PackageIconBox } from "@/apps/applications/FeaturedBanner";
import type { PackageEntry } from "@/core/ports/package-source";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { RefreshCwIcon, XIcon } from "@/ui/components/ui/symbols";
import { packageKey } from "./data";

/** What the rows, the cards and the info pane can ask for. */
export interface PackageActions {
  select: (entry: PackageEntry) => void;
  install: (entry: PackageEntry) => void;
  open: (entry: PackageEntry) => void;
  update: (entry: PackageEntry) => void;
  remove: (entry: PackageEntry) => void;
}

/** "Installing…", "Waiting…": what is going on with a package, if anything. */
export type ActivityOf = (entry: PackageEntry) => string | undefined;

/** Libraries, and packages of several applications, have nothing to open. */
export const canOpen = (entry: PackageEntry) => entry.installed && Boolean(entry.launchId);

const PackageRow = React.memo(function PackageRow({
  entry,
  iconUrl,
  selected,
  activity,
  hasUpdate,
  style,
  actions,
}: {
  entry: PackageEntry;
  iconUrl?: string;
  selected: boolean;
  activity?: string;
  hasUpdate: boolean;
  style: React.CSSProperties;
  actions: PackageActions;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      data-selected={selected ? "true" : undefined}
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        actions.select(entry);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (activity) return;
        if (canOpen(entry)) actions.open(entry);
        else if (!entry.installed) actions.install(entry);
      }}
      onKeyDown={(e) => {
        // Not the keys of the buttons inside.
        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        actions.select(entry);
      }}
      className="piloti-apps-row piloti-apps-row-virtual"
    >
      <div className="flex min-w-0 items-center gap-3">
        <PackageIconBox url={iconUrl} title={entry.name} className="size-10" />
        <div className="min-w-0">
          <div className="piloti-apps-row-title">{entry.name}</div>
          <p className="piloti-apps-row-subtitle">{entry.summary || entry.id}</p>
        </div>
      </div>

      <div
        className="flex shrink-0 items-center gap-1.5"
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {activity ? (
          <Button type="button" size="sm" variant="secondary" disabled>
            {activity}
          </Button>
        ) : (
          <>
            {hasUpdate && (
              <button
                type="button"
                title={_("Update")}
                aria-label={_("Update")}
                data-tone="accent"
                onClick={() => actions.update(entry)}
                className="piloti-apps-icon-btn"
              >
                <RefreshCwIcon className="size-3.5" />
              </button>
            )}
            {entry.installed && entry.protection !== "essential" && (
              <button
                type="button"
                title={_("Uninstall")}
                aria-label={_("Uninstall")}
                data-tone="danger"
                onClick={() => actions.remove(entry)}
                className="piloti-apps-icon-btn"
              >
                <XIcon className="size-3.5" />
              </button>
            )}
            {canOpen(entry) && (
              <Button type="button" size="sm" variant="secondary" onClick={() => actions.open(entry)}>
                {_("Open")}
              </Button>
            )}
            {!entry.installed && (
              <Button type="button" size="sm" onClick={() => actions.install(entry)}>
                {_("Install")}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
});

export function PackageList({
  entries,
  scrollRef,
  selectedKey,
  activityOf,
  hasUpdate,
  iconOf,
  actions,
}: {
  entries: readonly PackageEntry[];
  scrollRef: React.RefObject<HTMLElement | null>;
  selectedKey: string | null;
  activityOf: ActivityOf;
  hasUpdate: (entry: PackageEntry) => boolean;
  iconOf: (entry: PackageEntry) => string | undefined;
  actions: PackageActions;
}) {
  const rows = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 62,
    overscan: 8,
    getItemKey: (index) => (entries[index] ? packageKey(entries[index].source, entries[index].id) : index),
  });
  return (
    <section className="piloti-apps-section">
      <div className="piloti-apps-list relative" style={{ height: `${rows.getTotalSize()}px` }}>
        {rows.getVirtualItems().map((row) => {
          const entry = entries[row.index];
          if (!entry) return null;
          const key = packageKey(entry.source, entry.id);
          return (
            <PackageRow
              key={key}
              entry={entry}
              iconUrl={iconOf(entry)}
              selected={selectedKey === key}
              activity={activityOf(entry)}
              hasUpdate={hasUpdate(entry)}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${row.start}px)`,
              }}
              actions={actions}
            />
          );
        })}
      </div>
    </section>
  );
}
