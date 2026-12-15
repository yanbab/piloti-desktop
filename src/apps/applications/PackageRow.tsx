/** Rows of packages, whatever their source, and the list that draws only those in view. */
import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { PackageIconBox } from "@/apps/applications/FeaturedBanner";
import type { PackageEntry } from "@/core/ports/package-source";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { InstallButton } from "@/apps/applications/InstallButton";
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

/** The same app in other sources, and how to name a source. */
export interface PackageAlternatives {
  alternativesOf: (entry: PackageEntry) => readonly PackageEntry[];
  sourceName: (entry: PackageEntry) => string;
}

/** What Open, Update and Uninstall act on: the entry, or its copy installed from another source. */
export const installedTarget = (entry: PackageEntry, alternatives: readonly PackageEntry[]): PackageEntry =>
  entry.installed ? entry : (alternatives.find((other) => other.installed) ?? entry);

const PackageRow = React.memo(function PackageRow({
  entry,
  iconUrl,
  selected,
  activity,
  hasUpdate,
  style,
  actions,
  alternatives,
  sourceName,
}: {
  entry: PackageEntry;
  iconUrl?: string;
  selected: boolean;
  activity?: string;
  hasUpdate: boolean;
  style: React.CSSProperties;
  actions: PackageActions;
  alternatives: readonly PackageEntry[];
  sourceName: (entry: PackageEntry) => string;
}) {
  const target = installedTarget(entry, alternatives);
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
        if (canOpen(target)) actions.open(target);
        else if (!target.installed) actions.install(entry);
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
                onClick={() => actions.update(target)}
                className="piloti-apps-icon-btn"
              >
                <RefreshCwIcon className="size-3.5" />
              </button>
            )}
            {target.installed && target.protection !== "essential" && (
              <button
                type="button"
                title={_("Uninstall")}
                aria-label={_("Uninstall")}
                data-tone="danger"
                onClick={() => actions.remove(target)}
                className="piloti-apps-icon-btn"
              >
                <XIcon className="size-3.5" />
              </button>
            )}
            {canOpen(target) && (
              <Button type="button" size="sm" variant="secondary" onClick={() => actions.open(target)}>
                {_("Open")}
              </Button>
            )}
            {!target.installed && (
              <InstallButton
                entry={entry}
                alternatives={alternatives}
                sourceName={sourceName}
                onInstall={actions.install}
                size="sm"
              />
            )}
          </>
        )}
      </div>
    </div>
  );
});

const noAlternatives = (): readonly PackageEntry[] => [];

export function PackageList({
  entries,
  scrollRef,
  selectedKey,
  activityOf,
  hasUpdate,
  iconOf,
  actions,
  alternativesOf = noAlternatives,
  sourceName = (entry) => entry.source,
}: Partial<PackageAlternatives> & {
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
          const alternatives = alternativesOf(entry);
          const target = installedTarget(entry, alternatives);
          return (
            <PackageRow
              key={key}
              entry={entry}
              iconUrl={iconOf(entry)}
              selected={selectedKey === key}
              activity={activityOf(entry) ?? alternatives.map(activityOf).find(Boolean)}
              hasUpdate={hasUpdate(target)}
              alternatives={alternatives}
              sourceName={sourceName}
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
