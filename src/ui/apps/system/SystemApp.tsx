import { DndKitDragSession } from "@/ui/dnd/dnd-kit-session";
import { HeaderBar } from "@/ui/components/elements/header-bar";
import * as React from "react";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragMoveEvent,
} from "@dnd-kit/core";
import { AppSquircleIcon } from "@/ui/components/common/AppSymbol";
import {
  ListView,
  ListViewCell,
  ListViewHeader,
  ListViewRow,
  nextListViewSort,
  type ListViewSort,
} from "@/ui/components/ui/list-view";
import { WindowControlButton } from "@/ui/components/ui/window";
import { APP_CATALOG } from "@/core/data/catalog";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { demoPid, setDemoApps } from "@/platform/shared/demo-processes";
import type { ShellWindow } from "@/core/ports/shell-host";
import {
  appUsage,
  carryPss,
  cpuPercent,
  desktopUsage,
  remainingUsage,
  type ProcessUsage,
  type SystemSample,
} from "@/core/system/system-stats";
import { useSetting } from "@/ui/hooks/use-setting";
import {
  monitorSettings,
  type MonitorAppInfo,
  type SystemHost,
} from "@/ui/apps/system/host";
import { DRAG_THRESHOLD, dragShuffleCss, settleFromOffset } from "@/ui/fx/drag-feedback";
import {
  formatWidgetLayout,
  parseWidgetLayout,
  placeWidget,
  type WidgetLayout,
  type WidgetSize,
} from "@/ui/apps/system/widget-grid";
import { MonitorIcon, SettingsIcon, XIcon } from "@/ui/components/ui/symbols";

/**
 * System: one page of widgets, always fitted to the window, that the
 * user places by dragging them on a grid, as icons on the desktop.
 *
 * The numbers come from `/proc` (`useSystemStats`), made up by the browser VFS
 * in the demo. Everything else comes from its host (`host.ts`): the windows,
 * app names and icons. It runs in the shell or in its own process.
 */

const TICK_MS = 2000;
const HISTORY = 30;
/** Proportional memory is read every this many samples. */
const PSS_EVERY = 5;

type WidgetId = "memory" | "cpu" | "apps";
const GRID_COLS = 2;
const GRID_ROWS = 3;
const WIDGET_SIZES: Record<WidgetId, WidgetSize> = {
  memory: { cols: 1, rows: 1 },
  cpu: { cols: 1, rows: 1 },
  apps: { cols: 2, rows: 2 },
};
// Memory then CPU: the processor sits on the right.
const DEFAULT_LAYOUT: WidgetLayout<WidgetId> = {
  memory: { col: 0, row: 0 },
  cpu: { col: 1, row: 0 },
  apps: { col: 0, row: 1 },
};

interface AppStat {
  appId: string;
  name: string;
  /** Unset for an app with no process of its own. */
  cpu?: number; // %
  memMb?: number;
}

interface Stats {
  cpuHistory: number[]; // %, oldest first
  memUsedMb: number;
  memTotalMb: number;
  apps: AppStat[];
  /** The desktop itself, and the rest of the machine; unset outside Domicile. */
  desktop?: ProcessUsage;
  system?: ProcessUsage;
}

/**
 * Numbers from `/proc`, sampled while the window is open. `apps` lists the process ids
 * of the running apps' windows, as `appId:pid` pairs joined by commas.
 */
function useSystemStats(
  host: SystemHost,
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
      const next = await host.readSample({ pss: count++ % PSS_EVERY === 0 });
      if (stopped) return;
      if (next && prev) carryPss(prev, next);
      // CPU needs two samples: the second follows the first closely.
      const delay = next && !prev ? 500 : TICK_MS;
      if (next && prev) {
        cpuHistory = [...cpuHistory.slice(1), cpuPercent(prev, next)];
        setSampled({ cpuHistory, prev, next });
      }
      prev = next ?? prev;
      timer = window.setTimeout(() => void tick(), delay);
    };
    void tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [host]);

  return React.useMemo(() => {
    if (!sampled) {
      return { cpuHistory: Array.from({ length: HISTORY }, () => 0), memUsedMb: 0, memTotalMb: 0, apps: [] };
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
    return {
      cpuHistory,
      memUsedMb,
      desktop,
      system:
        desktop &&
        remainingUsage({ cpu: cpuPercent(prev, next), memMb: memUsedMb }, [desktop, ...usage.values()]),
      memTotalMb: next.memTotalKb / 1024,
      apps: runningAppIds.map((appId) => ({
        appId,
        name: info[appId]?.name ?? APP_CATALOG.find((a) => a.id === appId)?.name ?? appId,
        ...usage.get(appId),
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
  cell,
  elementRef,
  children,
}: {
  id: WidgetId;
  title: string;
  cell: { col: number; row: number };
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
        top: `${(cell.row / GRID_ROWS) * 100}%`,
        width: `${(size.cols / GRID_COLS) * 100}%`,
        height: `${(size.rows / GRID_ROWS) * 100}%`,
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        // The dragged widget follows the pointer; the others slide aside.
        transition: isDragging ? undefined : dragShuffleCss("left", "top"),
      }}
    >
      <section
        data-slot="monitor-widget"
        aria-label={title}
        {...listeners}
        className={cn(
          "flex h-full min-w-0 cursor-default flex-col gap-2 overflow-hidden rounded-ui-box bg-ui-group p-3",
          isDragging && "shadow-ui-popover"
        )}
      >
        <h2 className="shrink-0 text-ui-small font-semibold text-ui-label-secondary">{title}</h2>
        {children}
      </section>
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

function MemoryWidget({ used, total }: { used: number; total: number }) {
  const ratio = total > 0 ? used / total : 0;
  return (
    <>
      <div className="text-ui-title font-semibold tabular-nums text-ui-label">
        {total > 0 ? formatMb(used) : "—"}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
        <div className="h-full rounded-full bg-ui-accent transition-[width] duration-500" style={{ width: `${ratio * 100}%` }} />
      </div>
      <div className="text-ui-caption tabular-nums text-ui-label-secondary">
        {total > 0 ? _("%s of %s", formatMb(used), formatMb(total)) : "—"}
      </div>
    </>
  );
}

type AppSortKey = "name" | "memory" | "cpu";
const DEFAULT_APP_SORT: ListViewSort<AppSortKey> = { by: "cpu", dir: "desc" };

function parseAppSort(value: string): ListViewSort<AppSortKey> {
  const [by, dir] = value.split(":");
  return (by === "name" || by === "memory" || by === "cpu") && (dir === "asc" || dir === "desc")
    ? { by, dir }
    : DEFAULT_APP_SORT;
}

/** A line of the list: an app, or one of the two totals under them. */
function UsageRow({
  icon,
  name,
  action,
  cpu,
  memMb,
  ...row
}: React.ComponentProps<typeof ListViewRow> & {
  icon: React.ReactNode;
  name: string;
  action?: React.ReactNode;
  cpu?: number;
  memMb?: number;
}) {
  return (
    <ListViewRow {...row}>
      <ListViewCell>
        <div className="flex items-center gap-2">
          {icon}
          <span className="truncate text-ui-label">{name}</span>
          {action}
        </div>
      </ListViewCell>
      <ListViewCell align="right" className="tabular-nums text-ui-label-secondary">
        {memMb === undefined ? "—" : formatMb(memMb)}
      </ListViewCell>
      <ListViewCell align="right" className="tabular-nums text-ui-label-secondary">
        {cpu === undefined ? "—" : `${cpu.toFixed(1)} %`}
      </ListViewCell>
    </ListViewRow>
  );
}

/** The icon of a total, in the room an app icon takes. */
const TotalIcon = ({ icon: Icon }: { icon: React.ComponentType<{ className?: string }> }) => (
  <span className="flex size-6 shrink-0 items-center justify-center">
    <Icon className="size-4" />
  </span>
);

function AppsWidget({
  apps,
  desktop,
  system,
  info,
  onQuit,
}: {
  desktop?: ProcessUsage;
  system?: ProcessUsage;
  apps: AppStat[];
  info: Record<string, MonitorAppInfo>;
  onQuit: (appId: string) => void;
}) {
  const [sortSetting, setSortSetting] = useSetting(monitorSettings, "sort");
  const sort = parseAppSort(sortSetting);
  const sorted = React.useMemo(() => {
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...apps].sort((a, b) => {
      const diff =
        sort.by === "name"
          ? _(a.name).localeCompare(_(b.name))
          : sort.by === "memory"
            ? (a.memMb ?? -1) - (b.memMb ?? -1)
            : (a.cpu ?? -1) - (b.cpu ?? -1);
      return diff * factor || _(a.name).localeCompare(_(b.name));
    });
  }, [apps, sort]);

  if (apps.length === 0 && !desktop) {
    return <p className="py-2 text-ui-body text-ui-label-tertiary">{_("No apps running")}</p>;
  }
  return (
    // A long list scrolls inside its widget; the page never does.
    <div className="min-h-0 flex-1 overflow-y-auto">
    <ListView>
      <ListViewHeader<AppSortKey>
        columns={[
          { id: "name", label: _("Name") },
          { id: "memory", label: _("Memory"), align: "right", width: "96px" },
          { id: "cpu", label: _("CPU"), align: "right", width: "80px" },
        ]}
        sort={sort}
        onSort={(column) => {
          // Numbers start with the biggest, names with A.
          const next = nextListViewSort(sort, column, column === "name" ? "asc" : "desc");
          setSortSetting(`${next.by}:${next.dir}`);
        }}
      />
      <tbody>
        {sorted.map((app) => (
          <UsageRow
            key={app.appId}
            className="group"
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
          />
        ))}
        {/* Under the apps however they are sorted. */}
        {desktop && (
          <UsageRow
            data-total="desktop"
            title={_("The shell, Piloti's app windows and their helpers")}
            icon={<TotalIcon icon={MonitorIcon} />}
            name={_("Desktop")}
            {...desktop}
          />
        )}
        {system && (
          <UsageRow
            data-total="system"
            title={_("Everything else running on this computer")}
            icon={<TotalIcon icon={SettingsIcon} />}
            // Not "System": that is this app's own line.
            name={_("Rest of the system")}
            {...system}
          />
        )}
      </tbody>
    </ListView>
    </div>
  );
}

// ── App ──────────────────────────────────────────────────────────────────

export interface SystemAppProps {
  host: SystemHost;
}

/** The desktop's windows, from the host. */
function useShellWindows(host: SystemHost): readonly ShellWindow[] {
  const [windows, setWindows] = React.useState<readonly ShellWindow[]>([]);
  React.useEffect(() => host.shell.watchWindows(setWindows), [host]);
  return windows;
}

/** Names and icons of the running apps, asked for when the list changes. */
function useAppInfo(host: SystemHost, runningIds: string): Record<string, MonitorAppInfo> {
  const [info, setInfo] = React.useState<Record<string, MonitorAppInfo>>({});
  React.useEffect(() => {
    let current = true;
    const ask = () =>
      void host
        .describeApps(runningIds ? runningIds.split(",") : [])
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

export const SystemApp: React.FC<SystemAppProps> = ({ host }) => {
  const windows = useShellWindows(host);
  const runningIds = Array.from(new Set(windows.map((w) => w.appId))).join(",");
  // Only Linux client windows have a process of their own; in the demo each app is given one.
  const clientProcesses = windows.flatMap((w) => (w.pid ? [`${w.appId}:${w.pid}`] : [])).join(",");
  const runningAppIds = React.useMemo(
    () => (runningIds ? runningIds.split(",") : []),
    [runningIds]
  );
  if (host.simulatedProcesses) setDemoApps(runningAppIds);
  const processes = host.simulatedProcesses
    ? runningAppIds.map((appId) => `${appId}:${demoPid(appId)}`).join(",")
    : clientProcesses;
  const info = useAppInfo(host, runningIds);
  const stats = useSystemStats(host, processes, runningAppIds, info);

  const quitApp = (appId: string) => {
    for (const w of windows) if (w.appId === appId) host.shell.closeWindow(w.id);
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

  const dropLayout = ({ active, delta }: DragMoveEvent) => {
    const grid = gridRef.current;
    if (!grid) return layout;
    const id = active.id as WidgetId;
    const target = {
      col: layout[id].col + Math.round(delta.x / (grid.clientWidth / GRID_COLS)),
      row: layout[id].row + Math.round(delta.y / (grid.clientHeight / GRID_ROWS)),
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
    const dy = event.delta.y - (next[id].row - layout[id].row) * (grid.clientHeight / GRID_ROWS);
    requestAnimationFrame(() => settleFromOffset(el, dx, dy));
  };
  // While dragging, the dragged widget stays put in the layout and follows the pointer.
  const shown = drag ? { ...drag.layout, [drag.id]: layout[drag.id] } : layout;

  const renderWidget = (id: WidgetId) => {
    const props = { id, cell: shown[id], elementRef };
    switch (id) {
      case "cpu":
        return (
          <Widget key={id} {...props} title={_("CPU")}>
            <CpuWidget history={stats.cpuHistory} />
          </Widget>
        );
      case "memory":
        return (
          <Widget key={id} {...props} title={_("Memory")}>
            <MemoryWidget used={stats.memUsedMb} total={stats.memTotalMb} />
          </Widget>
        );
      case "apps":
        return (
          <Widget key={id} {...props} title={_("Apps")}>
            <AppsWidget
              apps={stats.apps}
              desktop={stats.desktop}
              system={stats.system}
              info={info}
              onQuit={quitApp}
            />
          </Widget>
        );
    }
  };

  return (
    <div
      data-slot="system"
      className="flex h-full w-full flex-col overflow-hidden bg-[color-mix(in_srgb,var(--ui-accent)_10%,var(--ui-window))] text-ui-label select-none"
    >
      <HeaderBar className="border-transparent bg-transparent">
        <HeaderBar.Title>{_("System")}</HeaderBar.Title>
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
        <p className="mt-1 shrink-0 text-center text-ui-caption text-ui-label-tertiary">
          {host.simulatedProcesses
            ? _("Simulated values in the demo.")
            : stats.desktop
              ? _("Apps without figures are counted in Desktop.")
              : _("Apps without figures run inside the desktop or share its browser.")}
        </p>
      </div>
    </div>
  );
};
