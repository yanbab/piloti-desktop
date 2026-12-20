/**
 * Packages as small cards, whatever their source: the grid that draws only the
 * rows in view, and the one menu that a right click on any card opens. A card
 * holds no buttons: its actions are in the info pane and that menu.
 */
import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { PackageIconBox } from "@/apps/applications/FeaturedBanner";
import type { PackageEntry } from "@/core/ports/package-source";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { MENU_ITEM_CLASS, MENU_SEPARATOR_CLASS } from "@/ui/components/ui/menu-styles";
import { PointMenu } from "@/ui/components/ui/point-menu";
import { ArrowUpCircleIcon } from "@/ui/components/ui/symbols";
import { CheckCircle2Icon } from "lucide-react";
import { packageKey } from "./data";

/** What the cards, the menu and the info pane can ask for. */
export interface PackageActions {
  select: (entry: PackageEntry) => void;
  install: (entry: PackageEntry) => void;
  open: (entry: PackageEntry) => void;
  update: (entry: PackageEntry) => void;
  remove: (entry: PackageEntry) => void;
  /** The package menu, where the pointer is. */
  menu: (entry: PackageEntry, at: { x: number; y: number }) => void;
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

/** A card's size in the grid: the grid lays its rows out itself. */
const CARD_MIN_WIDTH = 216;
const CARD_HEIGHT = 74;
const CARD_GAP = 10;

export const PackageCard = React.memo(function PackageCard({
  entry,
  iconUrl,
  subtitle,
  selected,
  activity,
  hasUpdate,
  installed,
  style,
  actions,
  onOpen,
}: {
  entry: PackageEntry;
  iconUrl?: string;
  /** Under the name: the summary unless told otherwise. */
  subtitle?: string;
  selected: boolean;
  activity?: string;
  hasUpdate?: boolean;
  installed?: boolean;
  style?: React.CSSProperties;
  actions: PackageActions;
  /** Double click: opens it, or installs it. */
  onOpen?: () => void;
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
        if (!activity) onOpen?.();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        actions.select(entry);
        actions.menu(entry, { x: e.clientX, y: e.clientY });
      }}
      onKeyDown={(e) => {
        if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
          e.preventDefault();
          const box = e.currentTarget.getBoundingClientRect();
          actions.select(entry);
          actions.menu(entry, { x: box.left + 24, y: box.bottom - 8 });
          return;
        }
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        actions.select(entry);
      }}
      className="piloti-apps-card"
    >
      <PackageIconBox url={iconUrl} title={entry.name} className="size-12" />
      <div className="min-w-0 flex-1">
        <div className="piloti-apps-row-title">{entry.name}</div>
        <p className="piloti-apps-row-subtitle">{activity ?? subtitle ?? (entry.summary || entry.id)}</p>
      </div>
      {!activity && hasUpdate ? (
        <ArrowUpCircleIcon aria-label={_("Update available")} data-tone="accent" className="piloti-apps-card-badge" />
      ) : !activity && installed ? (
        <CheckCircle2Icon aria-label={_("Installed")} className="piloti-apps-card-badge" />
      ) : null}
    </div>
  );
});

const noAlternatives = (): readonly PackageEntry[] => [];

/** How many cards fit side by side in `element`, followed as it is resized. */
function useColumns(element: React.RefObject<HTMLElement | null>) {
  const [columns, setColumns] = React.useState(1);
  React.useLayoutEffect(() => {
    const el = element.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth === 0) return;
      setColumns(Math.max(1, Math.floor((el.clientWidth + CARD_GAP) / (CARD_MIN_WIDTH + CARD_GAP))));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [element]);
  return columns;
}

/** A long list of packages as cards: only the rows in view are drawn. */
export function PackageGrid({
  entries,
  scrollRef,
  selectedKey,
  activityOf,
  hasUpdate,
  iconOf,
  actions,
  alternativesOf = noAlternatives,
}: Partial<PackageAlternatives> & {
  entries: readonly PackageEntry[];
  scrollRef: React.RefObject<HTMLElement | null>;
  selectedKey: string | null;
  activityOf: ActivityOf;
  hasUpdate: (entry: PackageEntry) => boolean;
  iconOf: (entry: PackageEntry) => string | undefined;
  actions: PackageActions;
}) {
  const gridRef = React.useRef<HTMLDivElement | null>(null);
  const columns = useColumns(gridRef);
  const rowCount = Math.ceil(entries.length / columns);
  const rows = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => CARD_HEIGHT + CARD_GAP,
    overscan: 4,
    scrollMargin: gridRef.current?.offsetTop ?? 0,
  });
  return (
    <section className="piloti-apps-section">
      <div
        ref={gridRef}
        className="relative"
        style={{ height: `${Math.max(0, rows.getTotalSize() - CARD_GAP)}px` }}
      >
        {rows.getVirtualItems().map((row) => (
          <div
            key={row.key}
            className="absolute inset-x-0 top-0 grid"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gap: CARD_GAP,
              height: CARD_HEIGHT,
              transform: `translateY(${row.start - rows.options.scrollMargin}px)`,
            }}
          >
            {entries.slice(row.index * columns, row.index * columns + columns).map((entry) => {
              const key = packageKey(entry.source, entry.id);
              const alternatives = alternativesOf(entry);
              const target = installedTarget(entry, alternatives);
              return (
                <PackageCard
                  key={key}
                  entry={entry}
                  iconUrl={iconOf(entry)}
                  selected={selectedKey === key}
                  activity={activityOf(entry) ?? alternatives.map(activityOf).find(Boolean)}
                  hasUpdate={hasUpdate(target)}
                  installed={target.installed}
                  actions={actions}
                  onOpen={() => {
                    if (canOpen(target)) actions.open(target);
                    else if (!target.installed) actions.install(entry);
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The one package menu: what it offers follows the package it was opened on
 * (installed or not, with an update, being worked on).
 */
export function PackageMenu({
  entry,
  at,
  activity,
  hasUpdate,
  actions,
  alternatives,
  sourceName,
  onClose,
}: {
  entry: PackageEntry;
  at: { x: number; y: number };
  activity?: string;
  hasUpdate: boolean;
  actions: PackageActions;
  alternatives: readonly PackageEntry[];
  sourceName: (entry: PackageEntry) => string;
  onClose: () => void;
}) {
  const target = installedTarget(entry, alternatives);
  const item = (label: string, run: () => void, disabled = false) => (
    <button
      key={label}
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={() => {
        onClose();
        run();
      }}
      className={cn(MENU_ITEM_CLASS, "piloti-apps-menu-item w-full text-left")}
    >
      {label}
    </button>
  );
  const busy = Boolean(activity);
  const installChoices = [entry, ...alternatives].filter((choice) => !choice.installed);
  return (
    <PointMenu x={at.x} y={at.y} onClose={onClose}>
      {target.installed ? (
        <>
          {canOpen(target) && item(_("Open"), () => actions.open(target), busy)}
          {hasUpdate && item(_("Update"), () => actions.update(target), busy)}
          {target.protection !== "essential" && item(_("Uninstall"), () => actions.remove(target), busy)}
        </>
      ) : installChoices.length > 1 ? (
        installChoices.map((choice) =>
          item(_("Install from %s", sourceName(choice)), () => actions.install(choice), busy),
        )
      ) : (
        item(_("Install"), () => actions.install(entry), busy)
      )}
      <div role="separator" className={MENU_SEPARATOR_CLASS} />
      {item(_("Show Details"), () => actions.select(entry))}
    </PointMenu>
  );
}
