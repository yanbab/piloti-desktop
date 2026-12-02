import { useWindowTitle } from "@/ui/hooks/use-window-title";
import { AdvancedPane } from "@/ui/apps/console/AdvancedPane";
import { AppsModule } from "@/ui/apps/console/AppsModule";
import { HeaderBar } from "@/ui/components/elements/header-bar";
import { Badge } from "@/ui/components/ui/badge";
import { Button } from "@/ui/components/ui/button";
import { Segmented } from "@/ui/components/ui/segmented";
import { VFS_HOME } from "@/core/state/vfs-home";
import * as React from "react";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { useDisplays } from "@domicile-desktop/react/displays";
import { usePiloti } from "@/platform/shared/piloti";
import { useWatch } from "@domicile-desktop/react/use-watch";
import { GaugeIcon, DatabaseIcon } from "lucide-react";
import { AppWindowIcon, MonitorIcon } from "@/ui/components/ui/symbols";
import { ObjectView, themeGitHubLight, themeOneDark } from "react-obj-view";
import "react-obj-view/dist/react-obj-view.css";
import { AppSquircleIcon } from "@/ui/components/common/AppSymbol";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/ui/components/ui/tooltip";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";
import {
  useApps,
  useWindowManager,
  useDesktopSettings,
} from "@/ui/context/DesktopStateContext";
import {
  abbreviateDataImageUri,
} from "@/core/util/console-store";
import { parseIniText } from "@/core/config/piloti-ini";
import { _ } from "@/core/util/i18n";
import { getRenderCounts, resetRenderCounts } from "@/core/util/render-stats";
import { cn } from "@/core/util/utils";
import type { DesktopWindowInstance } from "@/core/windows/types";
import { windowKind, windowKindHint, windowKindLabel } from "@/core/windows/window-kind";
import { readProcessNames } from "@/platform/shared/system-commands";
import { vfsInspector, type WebVfsPerfStats } from "@/core/ports/vfs-inspector";
import {
  parseVfsStateString,
  readVfsStateString,
  subscribeVfsPath,
  VFS_STATE_PATHS,
  writeVfsStateString,
  listVfsStateFiles,
} from "@/core/state/vfs-state";

export type ConsoleModuleId = "inspector" | "advanced";

type InspectorSectionId = "windows" | "displays" | "state" | "performance";

/** Tab ids saved by older versions: Apps and Storage are now sections of Infos. */
function resolveLegacyModule(
  id: string | null | undefined,
): { module: ConsoleModuleId; section?: InspectorSectionId } | null {
  switch (id) {
    case "inspector":
    case "advanced":
      return { module: id };
    case "apps":
      return { module: "inspector", section: "performance" };
    case "storage":
      return { module: "inspector", section: "state" };
    default:
      return null;
  }
}

/** Component renders, and the demo's VFS persistence counters (writes, coalesced flushes, listener fan-out). */
function PerformanceSection() {
  const [stats, setStats] = React.useState<WebVfsPerfStats | undefined>(() => vfsInspector()?.stats());
  const [renders, setRenders] = React.useState(() => getRenderCounts());
  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setStats(vfsInspector()?.stats());
      setRenders(getRenderCounts());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const minutes = stats ? Math.max(1 / 60, (Date.now() - stats.startedAt) / 60_000) : 1;
  const avgFlush = stats && stats.flushes > 0 ? stats.totalFlushMs / stats.flushes : 0;
  const delivered = stats ? stats.listenerCalls + stats.listenerSkips : 0;
  const tiles = !stats ? [] : [
    { label: _("VFS writes / min"), value: (stats.writes / minutes).toFixed(1) },
    { label: _("Storage flushes / min"), value: (stats.flushes / minutes).toFixed(1) },
    {
      label: _("Writes per flush"),
      value: stats.flushes > 0 ? (stats.writes / stats.flushes).toFixed(1) : "—",
    },
    { label: _("Last flush"), value: `${stats.lastFlushMs.toFixed(1)} ms` },
    { label: _("Average flush"), value: `${avgFlush.toFixed(1)} ms` },
    { label: _("VFS JSON size"), value: `${(stats.lastJsonChars / 1024).toFixed(0)} KB` },
    { label: _("Listener wake-ups"), value: stats.listenerCalls },
    {
      label: _("Skipped by path filter"),
      value: delivered > 0 ? `${stats.listenerSkips} (${Math.round((stats.listenerSkips / delivered) * 100)}%)` : "0",
    },
    { label: _("Reloads from other windows"), value: stats.reloads },
  ];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-ui-body text-ui-label-secondary">
          {stats && _("Since %s", new Date(stats.startedAt).toLocaleTimeString())}
        </span>
        <button
          type="button"
          onClick={() => {
            vfsInspector()?.resetStats();
            resetRenderCounts();
            setStats(vfsInspector()?.stats());
            setRenders(getRenderCounts());
          }}
          className="rounded-ui-control bg-black/6 px-2.5 py-1 text-ui-small font-medium text-ui-label hover-fill:bg-black/10 dark:bg-white/10 dark:hover-fill:bg-white/15"
        >
          {_("Reset")}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {tiles.map((stat) => (
          <div
            key={stat.label}
            className="rounded-ui-box bg-ui-group px-3.5 py-2.5"
          >
            <div className="text-ui-small font-medium text-ui-label-secondary">{stat.label}</div>
            <div className="mt-0.5 truncate font-mono text-ui-body font-semibold text-ui-label">
              {stat.value}
            </div>
          </div>
        ))}
      </div>
      <InspectorJsonCard
        title={_("Component renders")}
        data={renders}
        themeMode={document.documentElement.classList.contains("dark") ? "dark" : "light"}
        count={Object.keys(renders).length}
      />
    </div>
  );
}

function InspectorJsonCard({
  title,
  data,
  themeMode,
  expandLevel = 1,
  count,
}: {
  title: string;
  data: unknown;
  themeMode: string;
  expandLevel?: number;
  count?: number;
}) {
  const isObject = typeof data === "object" && data !== null;
  return (
    <div className="overflow-hidden rounded-ui-box bg-ui-group">
      <div className="flex items-center justify-between border-b border-ui-separator px-3.5 py-2">
        <span className="text-ui-body font-semibold text-ui-label">{title}</span>
        {count !== undefined && (
          <span className="rounded-full bg-black/6 px-2 py-0.5 text-ui-caption font-medium text-ui-label-secondary dark:bg-white/10">
            {count}
          </span>
        )}
      </div>
      <div className="p-3">
        {isObject ? (
          <ObjectView
            valueGetter={() => data}
            name={title}
            expandLevel={expandLevel}
            style={
              {
                ...(themeMode === "light" ? themeGitHubLight : themeOneDark),
                backgroundColor: "transparent",
                "--bigobjview-bg-color": "transparent",
                fontSize: "var(--ui-font-body)",
              } as React.CSSProperties
            }
          />
        ) : (
          <pre className="font-mono text-ui-body text-ui-label-secondary select-text">
            {String(data ?? "null")}
          </pre>
        )}
      </div>
    </div>
  );
}


/** The command of each native window's process, read again as the set of pids changes. */
function useWindowProcessNames(windows: readonly DesktopWindowInstance[]): Map<number, string> {
  const piloti = usePiloti();
  const pids = [...new Set(windows.flatMap((w) => (w.waylandAppId && w.pid ? [w.pid] : [])))].sort(
    (a, b) => a - b,
  );
  const key = pids.join(",");
  const [names, setNames] = React.useState<Map<number, string>>(() => new Map());
  React.useEffect(() => {
    if (!key) return;
    let live = true;
    void readProcessNames(piloti, key.split(",").map(Number)).then((next) => {
      if (live) setNames(next);
    });
    return () => {
      live = false;
    };
  }, [key, piloti]);
  return names;
}

function InspectorModule({ initialSection }: { initialSection?: InspectorSectionId }) {
  const piloti = usePiloti();
  const displays = useDisplays() ?? [];
  const settings = useDesktopSettings(["connectedWifi", "installedWebApps", "themeMode", "wifiEnabled"]);
  const { compositor } = useCapabilities();
  const { getAppIconUrl } = useApps();
  const { windows, focusedWindowId, waylandPopups } = useWindowManager();
  const browserWindows =
    useWatch(piloti.browser, "change", () => piloti.browser.windows) ?? [];

  const [activeSection, setActiveSection] =
    React.useState<InspectorSectionId>(initialSection ?? "windows");
  const processNames = useWindowProcessNames(
    compositor && activeSection === "windows" ? windows : [],
  );
  const [expandedStatePath, setExpandedStatePath] = React.useState<string | null>(
    null
  );
  const inspectorSidebarRef = React.useRef<HTMLElement | null>(null);
  const inspectorContentRef = React.useRef<HTMLDivElement | null>(null);

  const sections: { id: InspectorSectionId; label: string; icon: React.ReactNode }[] = [
    { id: "windows", label: "Windows", icon: <AppWindowIcon className="size-4 shrink-0" /> },
    { id: "displays", label: "Displays", icon: <MonitorIcon className="size-4 shrink-0" /> },
    { id: "state", label: _("State"), icon: <DatabaseIcon className="size-4 shrink-0" /> },
    { id: "performance", label: _("Performance"), icon: <GaugeIcon className="size-4 shrink-0" /> },
  ];

  const {
    highlightedId: highlightedSection,
    onSidebarKeyDown: onInspectorSidebarKeyDown,
    onSidebarKeyUp: onInspectorSidebarKeyUp,
    onContentKeyDown: onInspectorContentKeyDown,
  } = useSidebarKeyboardNav({
    itemIds: sections.map((s) => s.id),
    activeId: activeSection,
    onActivate: (id) => setActiveSection(id),
    sidebarRef: inspectorSidebarRef,
    contentRef: inspectorContentRef,
  });

  const renderSectionTables = () => {
    switch (activeSection) {
      case "windows": {
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: _("Focused"), value: focusedWindowId ?? "—" },
                { label: _("Windows"), value: windows.length },
                { label: _("Wayland Popups"), value: waylandPopups.length },
                { label: _("Browser Windows"), value: browserWindows.length },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-ui-box bg-ui-group px-3.5 py-2.5"
                >
                  <div className="text-ui-small font-medium text-ui-label-secondary">
                    {stat.label}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-ui-body font-semibold text-ui-label">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            <div className="overflow-hidden rounded-ui-box bg-ui-group">
              <div className="flex items-center justify-between border-b border-ui-separator px-3.5 py-2">
                <span className="text-ui-body font-semibold text-ui-label">
                  {_("Windows")}
                </span>
                <span className="rounded-full bg-black/6 px-2 py-0.5 text-ui-caption font-medium text-ui-label-secondary dark:bg-white/10">
                  {windows.length}
                </span>
              </div>
              {windows.length === 0 ? (
                <div className="px-3.5 py-6 text-center text-ui-body text-ui-label-tertiary">
                  {_("No open windows.")}
                </div>
              ) : (
                <div className="divide-y divide-ui-separator">
                  {windows.map((w) => {
                    const flags = [
                      w.id === focusedWindowId ? "focused" : null,
                      w.minimized ? "minimized" : null,
                      w.maximized ? "maximized" : null,
                      w.fullscreen ? "fullscreen" : null,
                      w.tiled ? `tiled:${w.tiled}` : null,
                    ].filter((f): f is string => Boolean(f));
                    const processName = w.pid ? processNames.get(w.pid) : undefined;
                    const kind = windowKind(w, { compositor, processName });
                    return (
                      <div
                        key={w.id}
                        className="flex items-center gap-3 px-3.5 py-2.5 transition-colors hover-fill:bg-black/3 dark:hover-fill:bg-white/4"
                      >
                        <AppSquircleIcon
                          iconUrl={w.iconUrl ?? getAppIconUrl(w.appId)}
                          className="size-7 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-ui-body font-semibold text-ui-label">
                              {w.title || w.appId}
                            </span>
                            <span className="rounded bg-black/6 px-1.5 py-0.5 font-mono text-ui-caption text-ui-label-secondary dark:bg-white/10">
                              {w.appId}
                            </span>
                            {flags.map((flag) => (
                              <span
                                key={flag}
                                className={cn(
                                  "rounded-full px-1.5 py-0.5 text-ui-caption font-medium",
                                  flag === "focused"
                                    ? "bg-ui-accent/15 text-ui-accent"
                                    : "bg-black/6 text-ui-label-secondary dark:bg-white/10"
                                )}
                              >
                                {flag}
                              </span>
                            ))}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-ui-small text-ui-label-tertiary">
                            <span>id: {w.id}</span>
                            <span>ws: {w.workspace}</span>
                            <span>
                              {w.size.width}×{w.size.height} @ {w.position.x},{w.position.y}
                            </span>
                            <span>z: {w.zIndex}</span>
                            {w.pid ? (
                              <span>
                                pid: {w.pid}
                                {processName ? ` (${processName})` : ""}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <Badge
                          className="shrink-0"
                          tone={kind === "wayland" || kind === "x11" ? "accent" : "neutral"}
                          title={windowKindHint(kind)}
                        >
                          {windowKindLabel(kind)}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {waylandPopups.length > 0 && (
              <InspectorJsonCard
                title={_("Wayland Popups")}
                data={waylandPopups}
                themeMode={settings.themeMode}
                count={waylandPopups.length}
              />
            )}
            {browserWindows.length > 0 && (
              <InspectorJsonCard
                title={_("Browser Windows")}
                data={browserWindows}
                themeMode={settings.themeMode}
                count={browserWindows.length}
              />
            )}
          </div>
        );
      }
      case "displays":
        return (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-ui-box bg-ui-group">
              <div className="flex items-center justify-between border-b border-ui-separator px-3.5 py-2">
                <span className="text-ui-body font-semibold text-ui-label">
                  {_("Displays")}
                </span>
                <span className="rounded-full bg-black/6 px-2 py-0.5 text-ui-caption font-medium text-ui-label-secondary dark:bg-white/10">
                  {displays.length}
                </span>
              </div>
              {displays.length === 0 ? (
                <div className="px-3.5 py-6 text-center text-ui-body text-ui-label-tertiary">
                  {_("No displays reported.")}
                </div>
              ) : (
                <div className="divide-y divide-ui-separator">
                  {displays.map((d, idx) => {
                    const rec = d as unknown as Record<string, unknown>;
                    const x = rec.x ?? 0;
                    const y = rec.y ?? 0;
                    const w = rec.width ?? "—";
                    const h = rec.height ?? "—";
                    const name = String(rec.name ?? rec.model ?? rec.id ?? `Display ${idx + 1}`);
                    return (
                      <div
                        key={String(rec.id ?? idx)}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <MonitorIcon className="size-4 shrink-0 text-ui-label-secondary" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-ui-body font-semibold text-ui-label">
                                {name}
                              </span>
                              {Boolean(rec.primary) && (
                                <span className="rounded-full bg-ui-accent/15 px-1.5 py-0.5 text-ui-caption font-medium text-ui-accent">
                                  {_("Primary")}
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-ui-small text-ui-label-tertiary">
                              {String(w)}×{String(h)} @ {String(x)},{String(y)} · {String(rec.scale ?? 1)}×
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-ui-small text-ui-label-tertiary">
                          {String(rec.id ?? "—")}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            {displays.length > 0 && (
              <InspectorJsonCard
                title={_("Display Descriptors")}
                data={displays}
                themeMode={settings.themeMode}
              />
            )}
          </div>
        );
      case "state": {
        const stateRoots = [
          { label: "~/.config/piloti", prefix: `${VFS_HOME}/.config/piloti` },
          { label: "~/.local/state/piloti", prefix: `${VFS_HOME}/.local/state/piloti` },
          { label: "~/.local/share", prefix: `${VFS_HOME}/.local/share` },
          { label: "~/.cache/piloti", prefix: `${VFS_HOME}/.cache/piloti` },
        ];
        const allFiles = listVfsStateFiles().sort((a, b) => a.path.localeCompare(b.path));
        return (
          <div className="space-y-4">
            <InspectorJsonCard
              title={_("Settings")}
              data={settings}
              themeMode={settings.themeMode}
              expandLevel={2}
            />
            {stateRoots.map((group) => {
              const groupFiles = allFiles.filter(
                (f) =>
                  f.path === group.prefix ||
                  f.path.startsWith(`${group.prefix}/`)
              );
              return (
                <div
                  key={group.prefix}
                  className="overflow-hidden rounded-ui-box bg-ui-group"
                >
                  <div className="flex items-center justify-between border-b border-ui-separator px-3.5 py-2">
                    <span className="font-mono text-ui-body font-semibold text-ui-label">
                      {group.label}
                    </span>
                    <span className="rounded-full bg-black/6 px-2 py-0.5 text-ui-caption font-medium text-ui-label-secondary dark:bg-white/10">
                      {groupFiles.length}
                    </span>
                  </div>
                  {groupFiles.length === 0 ? (
                    <div className="px-3.5 py-4 text-ui-body text-ui-label-tertiary">
                      {_("No files found.")}
                    </div>
                  ) : (
                    <div className="divide-y divide-ui-separator">
                      {groupFiles.map((file) => {
                        const isOpen = expandedStatePath === file.path;
                        const content = file.content ?? "";
                        let parsedObj: Record<string, unknown> | unknown[] | null =
                          null;
                        if (file.path.endsWith(".json")) {
                          try {
                            const parsed = JSON.parse(content);
                            if (typeof parsed === "object" && parsed !== null) {
                              parsedObj = parsed as Record<string, unknown>;
                            }
                          } catch {
                            // fallback to plain text
                          }
                        } else if (file.path.endsWith(".ini")) {
                          try {
                            parsedObj = parseIniText(content);
                          } catch {
                            // fallback
                          }
                        }
                        return (
                          <div key={file.path}>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedStatePath(isOpen ? null : file.path)
                              }
                              className={cn(
                                "flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors",
                                isOpen
                                  ? "bg-black/4 dark:bg-white/6"
                                  : "hover-fill:bg-black/3 dark:hover-fill:bg-white/4"
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-mono text-ui-small font-medium text-ui-label">
                                  {file.path.slice(group.prefix.length + 1) || file.name}
                                </div>
                                <div className="font-mono text-ui-caption text-ui-label-tertiary">
                                  {formatByteSize(content.length)} ·{" "}
                                  {file.updatedAt
                                    ? new Date(file.updatedAt).toLocaleString()
                                    : "—"}
                                </div>
                              </div>
                            </button>
                            {isOpen && (
                              <div className="border-t border-ui-separator/60 bg-black/[0.02] p-3 dark:bg-white/[0.02]">
                                {parsedObj ? (
                                  <ObjectView
                                    valueGetter={() => parsedObj}
                                    name={file.name}
                                    expandLevel={2}
                                    style={
                                      {
                                        ...(settings.themeMode === "light"
                                          ? themeGitHubLight
                                          : themeOneDark),
                                        backgroundColor: "transparent",
                                        "--bigobjview-bg-color": "transparent",
                                        fontSize: "var(--ui-font-body)",
                                      } as React.CSSProperties
                                    }
                                  />
                                ) : (
                                  <pre className="max-h-64 overflow-auto font-mono text-ui-small break-words whitespace-pre-wrap text-ui-label select-text">
                                    {content || "—"}
                                  </pre>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            {vfsInspector() && (
              <div className="overflow-hidden rounded-ui-box bg-ui-group">
                <div className="border-b border-ui-separator px-3.5 py-2 text-ui-body font-semibold text-ui-label">
                  {_("Browser storage")}
                </div>
                <StorageModule className="h-[28rem]" />
              </div>
            )}
          </div>
        );
      }
      case "performance":
        return (
          <div className="space-y-6">
            <PerformanceSection />
            <div>
              <div className="mb-2 text-ui-body font-semibold text-ui-label">{_("Apps")}</div>
              <AppsModule />
            </div>
          </div>
        );
    }
  };

  return (
    <div className="flex min-h-0 flex-1">
      {/* Settings-style Left Sidebar (collapses to VS Code-style icon bar when narrow) */}
      <TooltipProvider delay={450}>
        <aside
          ref={inspectorSidebarRef}
          onKeyDown={onInspectorSidebarKeyDown}
          onKeyUp={onInspectorSidebarKeyUp}
          className="flex min-h-0 w-[52px] shrink-0 flex-col space-y-1 overflow-x-hidden overflow-y-auto border-r border-ui-separator bg-ui-sidebar p-1.5 transition-[width] duration-150 sm:w-44 sm:p-2"
        >
          {sections.map((section) => {
            const active = highlightedSection === section.id;
            const btn = (
              <button
                key={section.id}
                type="button"
                aria-label={section.label}
                data-sidebar-item={section.id}
                onClick={() => setActiveSection(section.id)}
                className={cn(
                  "flex w-full shrink-0 items-center gap-2.5 rounded-ui-control px-2.5 py-2 text-left text-ui-body transition-colors",
                  active
                    ? "bg-ui-accent font-medium text-white shadow-xs"
                    : "font-normal text-ui-label/85 hover-fill:bg-black/5 dark:hover-fill:bg-white/6"
                )}
              >
                <span className="shrink-0 opacity-85">{section.icon}</span>
                <span className="truncate opacity-0 transition-opacity duration-150 sm:opacity-100">
                  {section.label}
                </span>
              </button>
            );
            return (
              <Tooltip key={section.id}>
                <TooltipTrigger render={btn} />
                <TooltipContent
                  side="right"
                  sideOffset={-36}
                  className={cn(
                    "pointer-events-none h-[34px] gap-2.5 rounded-ui-control border border-ui-separator px-2.5 py-2 text-ui-body shadow-md sm:hidden",
                    active
                      ? "bg-ui-accent font-medium text-white shadow-xs"
                      : "bg-ui-sidebar font-normal text-ui-label"
                  )}
                >
                  <span className="shrink-0 opacity-85">{section.icon}</span>
                  <span className="whitespace-nowrap">{section.label}</span>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </aside>
      </TooltipProvider>

      {/* Right Content: Structured Tables */}
      <div
        ref={inspectorContentRef}
        onKeyDown={onInspectorContentKeyDown}
        className="flex min-w-0 flex-1 flex-col overflow-hidden bg-black/2 dark:bg-white/2"
      >
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {renderSectionTables()}
        </div>
      </div>
    </div>
  );
}

interface StorageEntry {
  key: string;
  rawValue: string;
  byteSize: number;
  isJson: boolean;
  formattedJson: string | null;
  parsedJson?: unknown;
}

function formatStorageKeyLabel(key: string): string {
  return key.replace(/^(?:piloti|residence)\./i, "").replace(/\.v\d+$/i, "");
}

interface DataImagePreview {
  label: string;
  src: string;
}

function isDataImageUri(val: string): boolean {
  return /^data:image\/[a-z0-9.+-]+(?:;[^,]*)?,/i.test(val.trim());
}

function extractDataImages(entry: StorageEntry): DataImagePreview[] {
  const trimmed = entry.rawValue.trim();
  if (isDataImageUri(trimmed)) {
    return [{ label: entry.key, src: trimmed }];
  }
  if (!entry.isJson) return [];

  const found: DataImagePreview[] = [];
  const visit = (node: unknown, path: string) => {
    if (found.length >= 256) return;
    if (typeof node === "string") {
      if (isDataImageUri(node)) {
        found.push({ label: path || entry.key, src: node.trim() });
      }
      return;
    }
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        visit(node[i], `${path}[${i}]`);
      }
      return;
    }
    if (typeof node === "object" && node !== null) {
      for (const [k, v] of Object.entries(node)) {
        visit(v, path ? `${path}.${k}` : k);
      }
    }
  };

  try {
    visit(JSON.parse(entry.rawValue), "");
  } catch {
    // ignore
  }
  return found;
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readLocalStorageEntries(): StorageEntry[] {
  const rawEntries = vfsInspector()?.backingStorage() ?? [];
  const encoder =
    typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  const entries: StorageEntry[] = [];
  for (const item of rawEntries) {
    const { key, value: rawValue } = item;
    const byteSize = encoder ? encoder.encode(rawValue).length : rawValue.length;
    let isJson = false;
    let formattedJson: string | null = null;
    let parsedJson: unknown;
    try {
      const parsed: unknown = JSON.parse(rawValue);
      isJson = true;
      formattedJson = JSON.stringify(
        parsed,
        (_k, val) => (typeof val === "string" ? abbreviateDataImageUri(val) : val),
        2
      );
      parsedJson = JSON.parse(formattedJson);
    } catch {
      // Plain non-JSON string value
    }
    entries.push({ key, rawValue, byteSize, isJson, formattedJson, parsedJson });
  }
  entries.sort((a, b) => a.key.localeCompare(b.key));
  return entries;
}

function StorageModule({ className }: { className?: string }) {
  const settings = useDesktopSettings(["connectedWifi", "installedWebApps", "themeMode", "wifiEnabled"]);
  const [entries, setEntries] = React.useState<StorageEntry[]>(() =>
    readLocalStorageEntries()
  );
  const [selectedKey, setSelectedKey] = React.useState<string | null>(
    () => entries[0]?.key ?? null
  );
  const storageSidebarRef = React.useRef<HTMLElement | null>(null);
  const storageContentRef = React.useRef<HTMLDivElement | null>(null);
  const {
    highlightedId: highlightedStorageKey,
    onSidebarKeyDown: onStorageSidebarKeyDown,
    onSidebarKeyUp: onStorageSidebarKeyUp,
    onContentKeyDown: onStorageContentKeyDown,
  } = useSidebarKeyboardNav({
    itemIds: entries.map((e) => e.key),
    activeId: selectedKey ?? entries[0]?.key ?? null,
    onActivate: (key) => setSelectedKey(key),
    sidebarRef: storageSidebarRef,
    contentRef: storageContentRef,
  });

  const refresh = React.useCallback(() => {
    const next = readLocalStorageEntries();
    setEntries(next);
    setSelectedKey((prev) =>
      prev && next.some((item) => item.key === prev)
        ? prev
        : (next[0]?.key ?? null)
    );
  }, []);

  React.useEffect(() => {
    refresh();
    const handleStorage = () => refresh();
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [refresh]);

  const activeEntry = React.useMemo(
    () =>
      entries.find((entry) => entry.key === selectedKey) ??
      entries[0] ??
      null,
    [entries, selectedKey]
  );

  const activeDisplayValue = activeEntry
    ? activeEntry.formattedJson !== null
      ? activeEntry.formattedJson
      : abbreviateDataImageUri(activeEntry.rawValue)
    : "";

  const activeImages = React.useMemo(
    () => (activeEntry ? extractDataImages(activeEntry) : []),
    [activeEntry]
  );

  const groupedStorageEntries = React.useMemo(() => {
    // "piloti.web.vfs.favorites.v1" -> section "VFS", entry "Favorites".
    const ACRONYMS: Record<string, string> = { vfs: "VFS", xdg: "XDG", usb: "USB", ini: "INI" };
    const capitalize = (text: string): string => {
      const words = text.replace(/[-_]+/g, " ").trim();
      if (!words) return "";
      const lower = words.toLowerCase();
      return ACRONYMS[lower] ?? words.charAt(0).toUpperCase() + words.slice(1);
    };
    const classify = (key: string): { section: string; shortLabel: string } => {
      const bare = key
        .replace(/^(?:piloti|residence)[.-]/i, "")
        .replace(/^web[.-]/i, "")
        .replace(/\.v\d+$/i, "");
      const dot = bare.split(".").filter(Boolean);
      let head = dot[0] ?? bare;
      let rest = dot.slice(1).join(" ");
      if (dot.length <= 1) {
        const dash = head.indexOf("-");
        if (dash > 0) {
          rest = head.slice(dash + 1);
          head = head.slice(0, dash);
        }
      }
      return { section: capitalize(head) || "Other", shortLabel: capitalize(rest) || _("Default") };
    };

    const map = new Map<string, Array<{ entry: StorageEntry; shortLabel: string }>>();
    for (const entry of entries) {
      const { section, shortLabel } = classify(entry.key);
      const list = map.get(section) ?? [];
      list.push({ entry, shortLabel });
      map.set(section, list);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([section, items]) => ({ section, items }));
  }, [entries]);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {/* Split Explorer */}
      {entries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-ui-label-secondary">
          <DatabaseIcon className="size-7 opacity-40" />
          <div className="text-ui-body font-medium">
            {_("No keys stored in localStorage.")}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* Left: Sectioned Sidebar with simple labels */}
          <aside
            ref={storageSidebarRef}
            onKeyDown={onStorageSidebarKeyDown}
            onKeyUp={onStorageSidebarKeyUp}
            className="w-40 shrink-0 space-y-3 overflow-y-auto border-r border-ui-separator bg-ui-sidebar p-2 sm:w-44"
          >
            {groupedStorageEntries.map((group) => (
              <div key={group.section} className="space-y-0.5">
                <div className="px-2.5 pb-1 text-ui-caption font-semibold tracking-wider text-ui-dim uppercase">
                  {group.section}
                </div>
                {group.items.map(({ entry, shortLabel }) => {
                  const isSelected = highlightedStorageKey === entry.key;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      data-sidebar-item={entry.key}
                      onClick={() => setSelectedKey(entry.key)}
                      className={cn(
                        "flex w-full items-center rounded-ui-control px-3 py-1.5 text-left transition-colors",
                        isSelected
                          ? "bg-ui-accent font-medium text-white shadow-xs"
                          : "font-normal text-ui-label/85 hover-fill:bg-black/5 dark:hover-fill:bg-white/6"
                      )}
                    >
                      <span className="truncate text-ui-body font-medium">
                        {shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </aside>

          {/* Right: Selected Entry Value Inspector with small key header */}
          {activeEntry ? (
            <div
              ref={storageContentRef}
              onKeyDown={onStorageContentKeyDown}
              className="flex min-w-0 flex-1 flex-col overflow-hidden bg-black/2 dark:bg-white/2"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-ui-separator bg-ui-window/60 px-4 py-1.5">
                <span className="truncate font-mono text-ui-small font-medium text-ui-dim select-text">
                  {activeEntry.key}
                </span>
                <span className="shrink-0 font-mono text-ui-caption text-ui-dim tabular-nums">
                  {activeEntry.rawValue.length} chars
                </span>
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-4">
                {activeImages.length > 0 && (
                  <div className="mb-4 flex flex-wrap gap-3 border-b border-ui-separator pb-4">
                    {activeImages.map((img) => (
                      <div
                        key={img.label}
                        className="flex flex-col gap-1.5 rounded-ui-control bg-black/4 p-2 dark:bg-white/5"
                      >
                        <img
                          src={img.src}
                          alt={img.label}
                          className="max-h-[512px] max-w-[512px] rounded object-contain"
                        />
                        <span className="max-w-[512px] truncate font-mono text-ui-caption text-ui-label-secondary">
                          {img.label}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {activeEntry.isJson &&
                typeof activeEntry.parsedJson === "object" &&
                activeEntry.parsedJson !== null ? (
                  <div className="rounded-ui-box bg-ui-group p-3.5">
                    <ObjectView
                      key={activeEntry.key}
                      valueGetter={() => activeEntry.parsedJson}
                      name={formatStorageKeyLabel(activeEntry.key)}
                      expandLevel={2}
                      style={
                        {
                          ...(settings.themeMode === "light"
                            ? themeGitHubLight
                            : themeOneDark),
                          backgroundColor: "transparent",
                          "--bigobjview-bg-color": "transparent",
                          fontSize: "var(--ui-font-body)",
                        } as React.CSSProperties
                      }
                    />
                  </div>
                ) : (
                  <pre className="rounded-ui-box bg-ui-group p-3.5 font-mono text-ui-body leading-relaxed break-words whitespace-pre-wrap text-ui-label select-text">
                    {activeDisplayValue}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center p-4 text-ui-body text-ui-label-tertiary">
              {_("Select a key to inspect its stored state.")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ConsoleApp({
  initialModule,
}: {
  initialModule?: string;
}) {
  const { launchApp } = useWindowManager();

  const DEVTOOLS_ACTIVE_MODULE_KEY = "piloti.devtools.activeModule.v1";
  const [initialSection, setInitialSection] = React.useState<InspectorSectionId | undefined>(
    () => resolveLegacyModule(initialModule)?.section,
  );

  const [activeModule, setActiveModule] = React.useState<ConsoleModuleId>(
    () => {
      const fromPayload = resolveLegacyModule(initialModule);
      if (fromPayload) return fromPayload.module;
      try {
        const saved = readVfsStateString(
          VFS_STATE_PATHS.devtoolsModule,
          DEVTOOLS_ACTIVE_MODULE_KEY
        )?.trim();
        const resolved = resolveLegacyModule(saved);
        if (resolved) return resolved.module;
      } catch {
        // ignore storage errors
      }
      return "inspector";
    }
  );

  React.useEffect(() => {
    const resolved = resolveLegacyModule(initialModule);
    if (resolved) {
      setActiveModule(resolved.module);
      setInitialSection(resolved.section);
    }
  }, [initialModule]);

  React.useEffect(() => {
    return subscribeVfsPath(VFS_STATE_PATHS.devtoolsModule, (raw) => {
      const resolved = resolveLegacyModule(parseVfsStateString(raw));
      if (resolved) {
        setActiveModule(resolved.module);
      }
    });
  }, []);

  React.useEffect(() => {
    try {
      writeVfsStateString(VFS_STATE_PATHS.devtoolsModule, activeModule);
    } catch {
      // ignore storage errors
    }
  }, [activeModule]);

  const modules: { id: ConsoleModuleId; label: string; badge?: number }[] = [
    { id: "inspector", label: _("Infos") },
    { id: "advanced", label: _("Advanced") },
  ];
  useWindowTitle(modules.find((m) => m.id === activeModule)?.label ?? null);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-ui-window text-ui-label">
      {/* Header / Module Switcher */}
      <HeaderBar>
        <HeaderBar.Title interactive>
          <Segmented value={activeModule} onChange={setActiveModule} options={modules} />
        </HeaderBar.Title>
        <HeaderBar.End>
          {/* The trace of the shell lives in its own app, out of the shell. */}
          <Button variant="ghost" size="sm" onClick={() => launchApp("logs")}>
            {_("Logs")}
          </Button>
        </HeaderBar.End>
      </HeaderBar>

      {/* Active module */}
      {activeModule === "inspector" && (
        <InspectorModule key={initialSection ?? "default"} initialSection={initialSection} />
      )}
      {activeModule === "advanced" && (
        <div className="min-h-0 flex-1 overflow-auto p-4">
          <AdvancedPane />
        </div>
      )}
    </div>
  );
}

