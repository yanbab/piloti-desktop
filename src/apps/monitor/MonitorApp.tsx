import { DndKitDragSession } from "@/ui/dnd/dnd-kit-session";
import { HeaderBar } from "@/ui/components/elements/header-bar";
import * as React from "react";
import { ChevronRightIcon } from "lucide-react";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragMoveEvent,
} from "@dnd-kit/core";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import {
  ListView,
  ListViewCell,
  ListViewHeader,
  ListViewRow,
  nextListViewSort,
  type ListViewSort,
} from "@/ui/components/ui/list-view";
import { StackedBar, StackedBarLegend, type StackedBarPart } from "@/ui/components/ui/stacked-bar";
import { WindowControlButton } from "@/ui/components/ui/window";
import { APP_CATALOG } from "@/core/data/catalog";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { demoPid, setDemoApps } from "@/platform/shared/demo-processes";
import type { ShellWindow } from "@/core/ports/shell-host";
import { compressionRatio, memoryBreakdown, type MemoryBreakdown } from "@/core/system/memory-breakdown";
import {
  appProcessIds,
  appUsage,
  carryPss,
  cpuPercent,
  desktopProcessIds,
  processGroup,
  type ProcessGroup,
  usageByName,
  desktopUsage,
  processDetails,
  serviceUsage,
  type NamedUsage,
  remainingUsage,
  type ProcessUsage,
  type SystemSample,
} from "@/core/system/system-stats";
import { useSetting } from "@/ui/hooks/use-setting";
import {
  monitorSettings,
  type MonitorAppInfo,
  type MonitorHost,
} from "@/apps/monitor/host";
import { DRAG_THRESHOLD, dragShuffleCss, settleFromOffset } from "@/ui/fx/drag-feedback";
import {
  formatWidgetLayout,
  parseWidgetLayout,
  placeWidget,
  type WidgetLayout,
  type WidgetSize,
} from "@/apps/monitor/widget-grid";
import { cpuLiveIcon } from "@/apps/monitor/live-icon";
import { StorageCard } from "@/ui/components/ui/storage-card";
import type { StorageUsage } from "@/core/system/storage-usage";
import { XIcon } from "@/ui/components/ui/symbols";
import { PilotiBrandIllustration } from "@/ui/components/elements/PilotiLogo";

/**
 * Monitor: one page of widgets, always fitted to the window, that the
 * user places by dragging them on a grid, as icons on the desktop.
 *
 * The numbers come from `/proc` (`useSystemStats`), made up by the browser VFS
 * in the demo. Everything else comes from its host (`host.ts`): the windows,
 * app names and icons. It runs in the shell or in its own process.
 */

const TICK_MS = 1000;
const HISTORY = 60;

/** The accent as the UI draws it (a resolved `rgb()`), for the Dock icon's SVG. */
function accentColor(): string | undefined {
  const probe = document.createElement("span");
  probe.style.color = "var(--ui-accent)";
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color || undefined;
}
/** Proportional memory is read every this many samples. */
const PSS_EVERY = 10;

type WidgetId = "memory" | "cpu" | "apps" | "storage";
const GRID_COLS = 2;
const GRID_ROWS = 3;
const WIDGET_SIZES: Record<WidgetId, WidgetSize> = {
  memory: { cols: 1, rows: 1 },
  cpu: { cols: 1, rows: 1 },
  apps: { cols: 2, rows: 1 },
  storage: { cols: 2, rows: 1 },
};
// The meters' row has a set height (half of a small window); the list takes the rest.
const METERS_PX = 212;
const METERS_HEIGHT = `min(${METERS_PX}px, 50%)`;
type Heights = Record<"meters" | "apps" | "storage", string>;
const kindOf = (id: WidgetId) => (id === "apps" || id === "storage" ? id : "meters");
/** The icon theme's name for the "System" line. */
const COMPUTER_ICON = "computer";
const BOX = "flex min-w-0 flex-col overflow-hidden rounded-ui-box bg-ui-group";
const TITLE = "shrink-0 text-ui-small font-semibold text-ui-label-secondary";
const CAPTION = "text-ui-caption tabular-nums text-ui-label-secondary";
// Memory then CPU: the processor sits on the right.
const DEFAULT_LAYOUT: WidgetLayout<WidgetId> = {
  memory: { col: 0, row: 0 },
  cpu: { col: 1, row: 0 },
  apps: { col: 0, row: 1 },
  storage: { col: 0, row: 2 },
};

interface AppStat {
  appId: string;
  name: string;
  /** Unset for an app with no process of its own. */
  cpu?: number; // %
  memMb?: number;
  group?: ProcessGroup;
  wait?: number;
  /** Its processes, when it has more than one. */
  processes?: NamedUsage[];
}

interface Stats {
  cpuHistory: number[]; // %, oldest first
  memUsedMb: number;
  memTotalMb: number;
  swapUsedMb: number;
  swapTotalMb: number;
  /** Where RAM and swap go; unset before the first sample. */
  breakdown?: MemoryBreakdown;
  apps: AppStat[];
  /** The desktop itself, and the rest of the machine; unset outside Domicile. */
  desktop?: ProcessUsage;
  desktopParts?: NamedUsage[];
  desktopWait?: number;
  /** Before the first sample. */
  loading?: boolean;
  desktopGroup?: ProcessGroup;
  system?: ProcessUsage;
  /** What `system` is made of. */
  services?: NamedUsage[];
}

/**
 * Numbers from `/proc`, sampled while the window is open. `apps` lists the process ids
 * of the running apps' windows, as `appId:pid` pairs joined by commas.
 */
function useSystemStats(
  host: MonitorHost,
  apps: string,
  runningAppIds: string[],
  info: Record<string, MonitorAppInfo>,
): Stats {
  const [sampled, setSampled] = React.useState<{
    cpuHistory: number[];
    prev: SystemSample;
    next: SystemSample;
  } | null>(null);

  React.useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    let prev: SystemSample | null = null;
    let count = 0;
    let cpuHistory = Array.from({ length: HISTORY }, () => 0);
    // A chain rather than an interval, so a slow sample never overlaps the next.
    const tick = async () => {
      let delay = TICK_MS;
      try {
        const next = await host.readSample({ pss: count++ % PSS_EVERY === 0 });
        if (stopped) return;
        if (next && prev) carryPss(prev, next);
        // CPU needs two samples: the second follows the first closely.
        delay = next && !prev ? 500 : TICK_MS;
        if (next && prev) {
          cpuHistory = [...cpuHistory.slice(1), cpuPercent(prev, next)];
          setSampled({ cpuHistory, prev, next });
        }
        prev = next ?? prev;
      } catch (err) {
        console.warn("[piloti] monitor sample error", err);
      } finally {
        if (!stopped) timer = window.setTimeout(() => void tick(), delay);
      }
    };
    void tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [host]);

  return React.useMemo(() => {
    if (!sampled) {
      return { cpuHistory: Array.from({ length: HISTORY }, () => 0), memUsedMb: 0, memTotalMb: 0, swapUsedMb: 0, swapTotalMb: 0, apps: [], loading: true };
    }
    const { cpuHistory, prev, next } = sampled;
    const appPids = new Map<string, number[]>();
    for (const pair of apps ? apps.split(",") : []) {
      const split = pair.lastIndexOf(":");
      const appId = pair.slice(0, split);
      const pid = Number(pair.slice(split + 1));
      if (pid > 0) appPids.set(appId, [...(appPids.get(appId) ?? []), pid]);
    }
    const usage = appUsage(prev, next, appPids);
    const memUsedMb = (next.memTotalKb - next.memAvailableKb) / 1024;
    const desktop = desktopUsage(prev, next, appPids) ?? undefined;
    const owned = appProcessIds(next, appPids);
    const ownPids = desktop ? desktopProcessIds(next, appPids) : null;
    const counted = desktop && new Set([...(ownPids ?? []), ...[...owned.values()].flat()]);
    const groupOf = (pid: number | undefined) =>
      pid === undefined ? undefined : processGroup(next.processes.get(pid)?.cgroup);
    const waitOf = (pid: number | undefined) =>
      pid === undefined ? undefined : next.cpuWait?.get(next.processes.get(pid)?.cgroup ?? "");
    return {
      cpuHistory,
      memUsedMb,
      desktop,
      desktopParts: ownPids ? usageByName(prev, next, ownPids) : undefined,
      desktopGroup: groupOf(ownPids?.values().next().value),
      desktopWait: waitOf(ownPids?.values().next().value),
      system:
        desktop &&
        remainingUsage({ cpu: cpuPercent(prev, next), memMb: memUsedMb }, [desktop, ...usage.values()]),
      services: counted && serviceUsage(prev, next, counted),
      memTotalMb: next.memTotalKb / 1024,
      swapUsedMb: (next.swapTotalKb - next.swapFreeKb) / 1024,
      swapTotalMb: next.swapTotalKb / 1024,
      breakdown: memoryBreakdown(next),
      apps: runningAppIds.map((appId) => ({
        appId,
        name: info[appId]?.name ?? APP_CATALOG.find((a) => a.id === appId)?.name ?? appId,
        ...usage.get(appId),
        group: groupOf(owned.get(appId)?.[0]),
        wait: waitOf(owned.get(appId)?.[0]),
        processes:
          (owned.get(appId)?.length ?? 0) > 1 ? processDetails(prev, next, owned.get(appId)!) : undefined,
      })),
    };
  }, [sampled, apps, runningAppIds, info]);
}

function formatMb(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} ${_("GB")}` : `${Math.round(mb)} ${_("MB")}`;
}

// ── Widgets ──────────────────────────────────────────────────────────────

function Widget({
  id,
  title,
  titleHidden,
  cell,
  top,
  height,
  elementRef,
  children,
}: {
  id: WidgetId;
  title: string;
  titleHidden?: boolean;
  cell: { col: number; row: number };
  top: string;
  height: string | undefined;
  elementRef: (id: WidgetId, el: HTMLElement | null) => void;
  children: React.ReactNode;
}) {
  const { listeners, setNodeRef, transform, isDragging } = useDraggable({ id });
  const size = WIDGET_SIZES[id];
  const ref = React.useCallback(
    (el: HTMLElement | null) => {
      setNodeRef(el);
      elementRef(id, el);
    },
    [id, setNodeRef, elementRef],
  );
  return (
    <div
      ref={ref}
      className={cn("absolute p-1.5", isDragging && "z-10")}
      style={{
        left: `${(cell.col / GRID_COLS) * 100}%`,
        top,
        width: `${(size.cols / GRID_COLS) * 100}%`,
        height,
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        // The dragged widget follows the pointer; the others slide aside.
        transition: isDragging ? undefined : dragShuffleCss("left", "top"),
      }}
    >
      <div {...listeners} className="flex min-w-0 cursor-default flex-col gap-1.5" style={{ height: height && "100%" }}>
        {id === "storage" ? (
          children
        ) : (
          <section
            data-slot="monitor-widget"
            aria-label={title}
            className={cn(BOX, "min-h-0 flex-1 gap-2 p-3", isDragging && "shadow-ui-popover")}
          >
            {!titleHidden && <h2 className={TITLE}>{title}</h2>}
            {children}
          </section>
        )}
      </div>
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const w = 100;
  const h = 32;
  const points = values
    .map((v, i) => `${(i / Math.max(1, values.length - 1)) * w},${h - (v / 100) * h}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
      <polygon points={`0,${h} ${points} ${w},${h}`} className="fill-ui-accent/15" />
      <polyline
        points={points}
        fill="none"
        className="stroke-ui-accent"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CpuWidget({ history }: { history: number[] }) {
  const current = history[history.length - 1] ?? 0;
  return (
    <div className="relative min-h-0 flex-1">
      <Sparkline values={history} />
      <div className="relative text-ui-title font-semibold tabular-nums text-ui-label">
        {Math.round(current)} %
      </div>
    </div>
  );
}

function ramParts(b: MemoryBreakdown): StackedBarPart[] {
  return [
    { label: _("Apps and system"), value: b.appsMb, tone: "primary", note: _("Memory in real use") },
    { label: _("Shared"), value: b.sharedMb, tone: "soft", note: _("Shared between programs (shm, tmpfs)") },
    { label: _("Compressed"), value: b.compressedMb, tone: "warm", note: _("RAM taken by zram and the zswap pool") },
    { label: _("Cache"), value: b.cacheMb, tone: "faint", note: _("Files kept in memory; given back when needed") },
  ];
}

function MemoryWidget({ used, total, breakdown }: { used: number; total: number; breakdown?: MemoryBreakdown }) {
  const parts = breakdown && total > 0 ? ramParts(breakdown) : [];
  return (
    <>
      <div className="flex items-baseline gap-2">
        <span className="text-ui-title font-semibold tabular-nums text-ui-label">{total > 0 ? formatMb(used) : "—"}</span>
        {total > 0 && <span className={CAPTION}>{_("of %s", formatMb(total))}</span>}
      </div>
      <StackedBar parts={parts} total={total} format={formatMb} className="h-2" />
      <StackedBarLegend parts={parts} />
    </>
  );
}

function swapParts(swap: NonNullable<MemoryBreakdown["swap"]>): StackedBarPart[] {
  const stored = (mb: number, ramMb: number) => {
    const ratio = compressionRatio(mb, ramMb);
    return ratio > 0 ? _("%s kept in %s of RAM (%s:1)", formatMb(mb), formatMb(ramMb), ratio.toFixed(1)) : undefined;
  };
  return [
    { label: _("On disk"), value: swap.diskMb, tone: "primary" },
    { label: _("zram"), value: swap.zramMb, tone: "warm", note: stored(swap.zramMb, swap.zramRamMb) },
    { label: _("zswap"), value: swap.zswapMb, tone: "warm-soft", note: stored(swap.zswapMb, swap.zswapRamMb) },
  ];
}

function SwapBox({ used, total, swap }: { used: number; total: number; swap?: MemoryBreakdown["swap"] }) {
  const parts = swap ? swapParts(swap) : [];
  return (
    <div aria-label={_("Swap")} role="group" className="mt-auto flex shrink-0 flex-col gap-1 border-t border-ui-separator/60 pt-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className={TITLE}>{_("Swap")}</h2>
        <span className={cn(CAPTION, "truncate")}>{_("%s of %s", formatMb(used), formatMb(total))}</span>
      </div>
      <StackedBar parts={parts} total={total} format={formatMb} className="h-1.5" />
      {parts.filter((part) => part.value > 0).length > 1 && <StackedBarLegend parts={parts} />}
    </div>
  );
}

type AppSortKey = "name" | "memory" | "cpu" | "group" | "wait";
/** The CPU groups: apps share the machine equally with the desktop's session. */
const GROUP_LABELS: Record<ProcessGroup, string> = { apps: "Apps", session: "Desktop", system: "System" };

const DEFAULT_APP_SORT: ListViewSort<AppSortKey> = { by: "cpu", dir: "desc" };

function parseAppSort(value: string): ListViewSort<AppSortKey> {
  const [by, dir] = value.split(":");
  return (by === "name" || by === "memory" || by === "cpu") && (dir === "asc" || dir === "desc")
    ? { by, dir }
    : DEFAULT_APP_SORT;
}

/** A line of the list: an app, one of the two totals under them, or a part of one. */
function UsageRow({
  icon,
  name,
  action,
  cpu,
  memMb,
  group,
  wait,
  open,
  onToggle,
  nested,
  ...row
}: React.ComponentProps<typeof ListViewRow> & {
  icon: React.ReactNode;
  name: string;
  action?: React.ReactNode;
  cpu?: number;
  memMb?: number;
  group?: ProcessGroup;
  wait?: number;
  /** Set for a line that has parts under it. */
  open?: boolean;
  onToggle?: () => void;
  nested?: boolean;
}) {
  return (
    <ListViewRow plain {...row}>
      {/* Takes what the numbers leave, so a long name is cut short. */}
      <ListViewCell className="w-full max-w-0">
        <div className={cn("flex items-center gap-2", nested && "pl-8")}>
          {onToggle ? (
            <button
              type="button"
              aria-expanded={open}
              aria-label={_("Show details of %s", name)}
              // Not the start of a widget drag.
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggle}
              className="-mr-1 flex size-4 shrink-0 items-center justify-center text-ui-label-tertiary"
            >
              <ChevronRightIcon className={cn("size-3.5 transition-transform duration-150", open && "rotate-90")} />
            </button>
          ) : (
            <span className="-mr-1 size-4 shrink-0" />
          )}
          {icon}
          <span className="ui-one-line text-ui-label">{name}</span>
          {action}
        </div>
      </ListViewCell>
      <ListViewCell className="whitespace-nowrap text-ui-label-secondary">
        {group ? _(GROUP_LABELS[group]) : ""}
      </ListViewCell>
      <ListViewCell align="right" className="whitespace-nowrap tabular-nums text-ui-label-secondary">
        {memMb === undefined ? "—" : formatMb(memMb)}
      </ListViewCell>
      <ListViewCell align="right" className="whitespace-nowrap tabular-nums text-ui-label-secondary">
        {cpu === undefined ? "—" : `${cpu.toFixed(1)} %`}
      </ListViewCell>
      <ListViewCell align="right" className="whitespace-nowrap tabular-nums text-ui-label-secondary">
        {wait === undefined ? "" : `${wait.toFixed(0)} %`}
      </ListViewCell>
    </ListViewRow>
  );
}

function AppsWidget({
  apps,
  desktop,
  system,
  services,
  desktopParts,
  desktopGroup,
  desktopWait,
  loading,
  info,
  onQuit,
  onFocus,
}: {
  onFocus: (appId: string) => void;
  desktop?: ProcessUsage;
  system?: ProcessUsage;
  services?: NamedUsage[];
  desktopParts?: NamedUsage[];
  desktopGroup?: ProcessGroup;
  desktopWait?: number;
  loading?: boolean;
  apps: AppStat[];
  info: Record<string, MonitorAppInfo>;
  onQuit: (appId: string) => void;
}) {
  const [sortSetting, setSortSetting] = useSetting(monitorSettings, "sort");
  const sort = parseAppSort(sortSetting);
  const sorted = React.useCallback(
    <T extends { name: string; cpu?: number; memMb?: number }>(list: readonly T[]) => {
      const factor = sort.dir === "asc" ? 1 : -1;
      return [...list].sort((a, b) => {
        const diff =
          sort.by === "name"
            ? _(a.name).localeCompare(_(b.name))
            : sort.by === "memory"
              ? (a.memMb ?? -1) - (b.memMb ?? -1)
              : (a.cpu ?? -1) - (b.cpu ?? -1);
        return diff * factor || _(a.name).localeCompare(_(b.name));
      });
    },
    [sort.by, sort.dir],
  );
  const [open, setOpen] = React.useState<ReadonlySet<string>>(() => new Set());
  const [selected, setSelected] = React.useState<string>();
  const expander = (key: string) => ({
    open: open.has(key),
    onToggle: () =>
      setOpen((current) => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  });

  // Piloti's own apps are part of the desktop; the others stand alone.
  const own = apps.filter((app) => APP_CATALOG.some((entry) => entry.id === app.appId));
  const others = apps.filter((app) => !own.includes(app));
  // In the demo they have made-up processes of their own: add them to the total.
  const desktopTotal = desktop && {
    cpu: own.reduce((sum, app) => sum + (app.cpu ?? 0), desktop.cpu),
    memMb: own.reduce((sum, app) => sum + (app.memMb ?? 0), desktop.memMb),
  };

  const appRow = (app: AppStat, nested?: boolean) => (
    <React.Fragment key={app.appId}>
      <UsageRow
        className="group"
        nested={nested}
        selected={selected === app.appId}
        onClick={() => setSelected(app.appId)}
        onDoubleClick={() => onFocus(app.appId)}
        {...(app.processes && !nested ? expander(app.appId) : {})}
        icon={
          <AppSquircleIcon
            iconUrl={info[app.appId]?.iconUrl}
            squircle={false}
            className="size-6 shrink-0"
            glyphClassName="size-4"
          />
        }
        name={_(app.name)}
        action={
          <WindowControlButton
            aria-label={_("Quit %s", _(app.name))}
            title={_("Quit %s", _(app.name))}
            className="ml-auto size-5 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [&_svg]:size-3"
            // Not the start of a widget drag.
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onQuit(app.appId)}
          >
            <XIcon />
          </WindowControlButton>
        }
        cpu={app.cpu}
        memMb={app.memMb}
        group={app.group}
        wait={app.wait}
      />
      {!nested && open.has(app.appId) && app.processes && partRows(app.processes)}
    </React.Fragment>
  );
  const partRows = (parts: readonly NamedUsage[]) =>
    sorted(parts).map((part) => (
      <UsageRow key={part.key} nested icon={null} name={part.name} cpu={part.cpu} memMb={part.memMb} />
    ));

  if (loading || (apps.length === 0 && !desktop)) {
    return <p className="py-2 text-ui-body text-ui-label-tertiary">{loading ? _("Loading…") : _("No apps running")}</p>;
  }
  return (
    // A long list scrolls inside its widget; the page never does.
    <div className="min-h-0 flex-1 overflow-y-auto">
    <ListView>
      <ListViewHeader<AppSortKey>
        columns={[
          { id: "name", label: _("Application") },
          { id: "group", label: _("Group"), width: "80px", sortable: false },
          { id: "memory", label: _("Memory"), align: "right", width: "96px" },
          { id: "cpu", label: _("Processor"), align: "right", width: "96px" },
          { id: "wait", label: _("Wait"), align: "right", width: "72px", sortable: false },
        ]}
        sort={sort}
        onSort={(column) => {
          // Numbers start with the biggest, names with A.
          const next = nextListViewSort(sort, column, column === "name" ? "asc" : "desc");
          setSortSetting(`${next.by}:${next.dir}`);
        }}
      />
      <tbody>
        {sorted(desktop ? others : apps).map((app) => appRow(app))}
        {/* Under the apps however they are sorted. */}
        {desktop && (
          <UsageRow
            data-total="desktop"
            title={_("The shell, Piloti's app windows and their helpers")}
            icon={<PilotiBrandIllustration className="size-6 shrink-0" />}
            name={_("Desktop")}
            {...desktopTotal}
            group={desktopGroup}
            wait={desktopWait}
            {...(own.length > 0 || desktopParts?.length ? expander("desktop") : {})}
          />
        )}
        {desktop && open.has("desktop") && sorted(own).map((app) => appRow(app, true))}
        {desktop && open.has("desktop") && desktopParts && partRows(desktopParts)}
        {system && (
          <UsageRow
            data-total="system"
            title={_("Everything else running on this computer")}
            icon={<AppSquircleIcon iconUrl={info[COMPUTER_ICON]?.iconUrl} className="size-6 shrink-0" />}
            name={_("System")}
            {...system}
            {...(services?.length ? expander("system") : {})}
          />
        )}
        {system && services && open.has("system") && partRows(services.filter((s) => (s.memMb ?? 0) >= 1 || (s.cpu ?? 0) >= 0.1))}
      </tbody>
    </ListView>
    </div>
  );
}

// ── App ──────────────────────────────────────────────────────────────────

export interface MonitorAppProps {
  host: MonitorHost;
}

/** The desktop's windows, from the host. */
function useShellWindows(host: MonitorHost): readonly ShellWindow[] {
  const [windows, setWindows] = React.useState<readonly ShellWindow[]>([]);
  React.useEffect(() => host.shell.watchWindows(setWindows), [host]);
  return windows;
}

/** Names and icons of the running apps, asked for when the list changes. */
function useAppInfo(host: MonitorHost, runningIds: string): Record<string, MonitorAppInfo> {
  const [info, setInfo] = React.useState<Record<string, MonitorAppInfo>>({});
  React.useEffect(() => {
    let current = true;
    const ask = () =>
      void host
        .describeApps([...(runningIds ? runningIds.split(",") : []), COMPUTER_ICON])
        .then((next) => current && setInfo(next))
        .catch(() => undefined);
    ask();
    const stop = host.onAppsChanged?.(ask);
    return () => {
      current = false;
      stop?.();
    };
  }, [host, runningIds]);
  return info;
}

/** Read once, when the window opens: measuring folders is not free. */
function useStorage(host: MonitorHost) {
  const [usage, setUsage] = React.useState<StorageUsage | null>(null);
  const [measuring, setMeasuring] = React.useState(true);
  React.useEffect(() => {
    let live = true;
    void host
      .readStorage((next) => live && setUsage(next))
      .catch(() => undefined)
      .finally(() => live && setMeasuring(false));
    return () => {
      live = false;
    };
  }, [host]);
  return { usage, measuring };
}

export const MonitorApp: React.FC<MonitorAppProps> = ({ host }) => {
  const windows = useShellWindows(host);
  const runningIds = Array.from(new Set(windows.map((w) => w.appId))).join(",");
  // Only Linux client windows have a process of their own; in the demo each app is given one.
  const clientProcesses = windows.flatMap((w) => (w.pid ? [`${w.appId}:${w.pid}`] : [])).join(",");
  const runningAppIds = React.useMemo(
    () => (runningIds ? runningIds.split(",") : []),
    [runningIds]
  );
  React.useEffect(() => {
    if (host.simulatedProcesses) setDemoApps(runningAppIds);
  }, [host.simulatedProcesses, runningAppIds]);
  const processes = host.simulatedProcesses
    ? runningAppIds.map((appId) => `${appId}:${demoPid(appId)}`).join(",")
    : clientProcesses;
  const info = useAppInfo(host, runningIds);
  const stats = useSystemStats(host, processes, runningAppIds, info);
  // The Dock shows the CPU while Monitor is open.
  React.useEffect(() => {
    if (!stats.loading) host.setDockIcon(cpuLiveIcon(stats.cpuHistory, accentColor()));
  }, [host, stats.loading, stats.cpuHistory]);
  React.useEffect(() => () => host.setDockIcon(null), [host]);
  const storage = useStorage(host);

  const quitApp = (appId: string) => {
    for (const w of windows) if (w.appId === appId) host.shell.closeWindow(w.id);
  };

  const focusApp = (appId: string) => {
    const open = windows.find((w) => w.appId === appId);
    if (open) host.shell.focusWindow(open.id);
  };

  const [cells, setCells] = useSetting(monitorSettings, "widget-cells");
  const [layout, setLayout] = React.useState(() =>
    parseWidgetLayout(
      cells || undefined,
      DEFAULT_LAYOUT,
      WIDGET_SIZES,
      GRID_COLS,
      GRID_ROWS,
    ),
  );
  /** Where everything would go if dropped now. */
  const [drag, setDrag] = React.useState<{ id: WidgetId; layout: WidgetLayout<WidgetId> } | null>(null);
  const gridRef = React.useRef<HTMLDivElement>(null);
  const elements = React.useRef(new Map<WidgetId, HTMLElement>());
  const elementRef = React.useCallback((id: WidgetId, el: HTMLElement | null) => {
    if (el) elements.current.set(id, el);
    else elements.current.delete(id);
  }, []);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: DRAG_THRESHOLD } }));

  // The storage card is as high as its legend needs; the list takes what is left.
  const [storageHeight, setStorageHeight] = React.useState(100);
  const measureStorage = React.useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(() => setStorageHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const storageBox = `${storageHeight + 12}px`; // and the widget's padding
  const heights: Heights = {
    meters: METERS_HEIGHT,
    storage: storageBox,
    apps: `calc(100% - ${METERS_HEIGHT} - ${storageBox})`,
  };
  /** The kind of widget in each row, top first. */
  const rowsOf = (at: WidgetLayout<WidgetId>) => {
    const rows: (keyof Heights)[] = [];
    for (const id of Object.keys(at) as WidgetId[]) rows[at[id].row] = kindOf(id);
    return rows;
  };
  const topOf = (at: WidgetLayout<WidgetId>, row: number) => {
    const above = rowsOf(at).slice(0, row);
    return above.length ? `calc(${above.map((kind) => heights[kind]).join(" + ")})` : "0px";
  };
  /** How far down a row starts, in pixels. */
  const rowPx = (at: WidgetLayout<WidgetId>, row: number, grid: HTMLElement) => {
    const meters = Math.min(METERS_PX, grid.clientHeight / 2);
    const px = { meters, storage: storageHeight + 12, apps: grid.clientHeight - meters - storageHeight - 12 };
    return rowsOf(at).slice(0, row).reduce((sum, kind) => sum + px[kind], 0);
  };
  /** The row nearest to this height. */
  const rowAt = (y: number, grid: HTMLElement) => {
    const distances = Array.from({ length: GRID_ROWS }, (_unused, row) => Math.abs(rowPx(layout, row, grid) - y));
    return distances.indexOf(Math.min(...distances));
  };
  const dropLayout = ({ active, delta }: DragMoveEvent) => {
    const grid = gridRef.current;
    if (!grid) return layout;
    const id = active.id as WidgetId;
    const target = {
      col: layout[id].col + Math.round(delta.x / (grid.clientWidth / GRID_COLS)),
      row: rowAt(rowPx(layout, layout[id].row, grid) + delta.y, grid),
    };
    return placeWidget(layout, WIDGET_SIZES, id, target, GRID_COLS, GRID_ROWS);
  };
  const onDragMove = (event: DragMoveEvent) => {
    const id = event.active.id as WidgetId;
    const next = dropLayout(event);
    setDrag((prev) =>
      prev && formatWidgetLayout(prev.layout) === formatWidgetLayout(next)
        ? prev
        : { id, layout: next },
    );
  };
  const onDragEnd = (event: DragMoveEvent) => {
    const id = event.active.id as WidgetId;
    const next = dropLayout(event);
    const el = elements.current.get(id);
    const grid = gridRef.current;
    setDrag(null);
    setLayout(next);
    setCells(formatWidgetLayout(next));
    if (!el || !grid) return;
    // Glide from where it was let go to its cell.
    const dx = event.delta.x - (next[id].col - layout[id].col) * (grid.clientWidth / GRID_COLS);
    const dy = event.delta.y - (rowPx(next, next[id].row, grid) - rowPx(layout, layout[id].row, grid));
    requestAnimationFrame(() => settleFromOffset(el, dx, dy));
  };
  // While dragging, the dragged widget stays put in the layout and follows the pointer.
  const shown = drag ? { ...drag.layout, [drag.id]: layout[drag.id] } : layout;

  const renderWidget = (id: WidgetId) => {
    const props = {
      id,
      cell: shown[id],
      top: topOf(shown, shown[id].row),
      // The storage card sets its own height, which is then measured.
      height: id === "storage" ? undefined : heights[kindOf(id)],
      elementRef,
    };
    switch (id) {
      case "cpu":
        return (
          <Widget key={id} {...props} title={_("Processor")}>
            <CpuWidget history={stats.cpuHistory} />
          </Widget>
        );
      case "memory":
        return (
          <Widget
            key={id}
            {...props}
            title={_("Memory")}
          >
            <MemoryWidget used={stats.memUsedMb} total={stats.memTotalMb} breakdown={stats.breakdown} />
            {stats.swapTotalMb > 0 && <SwapBox used={stats.swapUsedMb} total={stats.swapTotalMb} swap={stats.breakdown?.swap} />}
          </Widget>
        );
      case "apps":
        return (
          <Widget key={id} {...props} title={_("Apps")} titleHidden>
            <AppsWidget
              apps={stats.apps}
              desktop={stats.desktop}
              system={stats.system}
              services={stats.services}
              desktopParts={stats.desktopParts}
              desktopGroup={stats.desktopGroup}
              desktopWait={stats.desktopWait}
              loading={stats.loading}
              info={info}
              onQuit={quitApp}
              onFocus={focusApp}
            />
          </Widget>
        );
      case "storage":
        return (
          <Widget key={id} {...props} title={_("Storage")} titleHidden>
            <div ref={measureStorage}>
              <StorageCard {...storage} />
            </div>
          </Widget>
        );
    }
  };

  return (
    <div
      data-slot="monitor"
      className="flex h-full w-full flex-col overflow-hidden bg-[color-mix(in_srgb,var(--ui-accent)_10%,var(--ui-window))] text-ui-label select-none"
    >
      <HeaderBar variant="transparent">
        <HeaderBar.Title>{_("Monitor")}</HeaderBar.Title>
      </HeaderBar>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-2.5 pb-2">
        <DndContext
          sensors={sensors}
          autoScroll={false}
          onDragMove={onDragMove}
          onDragEnd={onDragEnd}
          onDragCancel={() => setDrag(null)}
        >
          <DndKitDragSession />
          <div ref={gridRef} className="relative min-h-0 flex-1">
            {(Object.keys(DEFAULT_LAYOUT) as WidgetId[]).map(renderWidget)}
          </div>
        </DndContext>
      </div>
    </div>
  );
};
