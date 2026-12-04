import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowUpCircleIcon,
  FlaskConicalIcon,
  Gamepad2Icon,
  MusicIcon,
  PackageIcon,
  PaletteIcon,
  RefreshCwIcon,
  WrenchIcon,
  XIcon,
} from "@/ui/components/ui/symbols";
import {
  BriefcaseIcon,
  CheckCircle2Icon,
  Code2Icon,
  ExternalLinkIcon,
  LayersIcon,
  Loader2Icon,
  SparklesIcon,
} from "lucide-react";
import type { ApplicationsHost } from "@/apps/applications/host";
import {
  CATEGORY_LABELS,
  classifyFlatpakCategory,
  DEMO_FLATPAK_UPDATES,
  flathubIconUrl,
  INITIAL_FLATPAK_CAPS,
  MAX_OPERATION_LOG_LINES,
  parseFlatpakPayload,
  runSimulatedFlatpakStream,
  type ActiveOperation,
  type ApplicationsCategory,
  type FlatpakCatalogItem,
  type OperationKind,
  type OperationLogLine,
  type SortMode,
} from "@/apps/applications/data";
import { FeaturedBanner, FlatpakAppIcon } from "@/apps/applications/FeaturedBanner";
import { ProgressFooter } from "@/apps/applications/ProgressFooter";
import { COLLECTION_APPS } from "@/core/data/app-store-collections";
import { readVfsStateJson, VFS_STATE_PATHS, writeVfsStateJson } from "@/core/state/vfs-state";
import {
  getAppSecurityPrefs,
  readAppPermissionsMap,
  writeAppPermissionsMap,
  type AppPermissionsMap,
} from "@/core/system/app-permissions";
import type { FlatpakPermissionsState } from "@/core/system/flatpak-permissions";

const FLATPAK_PERMISSION_DEFS: ReadonlyArray<{
  key: keyof FlatpakPermissionsState;
  label: string;
}> = [
  { key: "network", label: "Network Access" },
  { key: "homeFiles", label: "Home Folder" },
  { key: "hostFiles", label: "Host Filesystem" },
  { key: "wayland", label: "Wayland Display" },
  { key: "audio", label: "Audio & Microphone" },
  { key: "devices", label: "Devices & USB" },
];
import { _ } from "@/core/util/i18n";
import {
  setXdgAppBadgeCount,
  setXdgAppProgress,
  setXdgAppUrgent,
} from "@/core/xdg/xdg-badge-count";
import { publishWindowMenuState } from "@/platform/shared/app-bridge";
import {
  ensureFlathubRemote,
  findFlatpaksByMimeType,
  formatFlatpakStatusMessage,
  getFlatpakAppDetails,
  getFlatpakPermissions,
  type FlatpakAppDetails,
  getPopularFlathubApps,
  installAptPackage,
  installDebPackage,
  installFlatpakApp,
  installFlatpakFile,
  listAptUpdates,
  listFlatpakUpdates,
  listInstalledFlatpaks,
  loadPopularFlathubHits,
  probeFlatpakCapabilities,
  refreshFlatpakAppstream,
  runAptUpgrade,
  searchFlatpaks,
  setFlatpakPermissionOverride,
  syncFlathubCatalog,
  uninstallFlatpakApp,
  updateAllFlatpaks,
  updateFlatpakApp,
  type AptUpdatePackage,
  type FlatpakAppEntry,
  type FlatpakCapabilities,
  type FlatpakUpdateEntry,
} from "@/platform/shared/flatpak";
import { usePiloti } from "@/platform/shared/piloti";
import { HeaderBar, HeaderHeading } from "@/ui/components/elements/header-bar";
import { AppSplitView, type SidebarItem } from "@/ui/components/elements/split-view";
import { Button } from "@/ui/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/ui/components/ui/context-menu";
import { HeaderSearch } from "@/ui/components/ui/header-search";
import {
  InfoPane,
  InfoPaneHeader,
  InfoPaneRow,
  InfoPaneRows,
  InfoPaneSection,
  InfoPaneSwitchRow,
  InfoPaneToggle,
  useInfoPane,
} from "@/ui/components/ui/info-pane";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";

export interface ApplicationsAppProps {
  windowId?: string;
  initialPayload?: string;
}

const PRIMARY_SIDEBAR_KEYS: Array<{
  id: ApplicationsCategory;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: "all", label: "Explore", icon: <SparklesIcon className="size-4" /> },
  { id: "installed", label: "Installed", icon: <CheckCircle2Icon className="size-4" /> },
  { id: "updates", label: "Updates", icon: <ArrowUpCircleIcon className="size-4" /> },
];

const COLLECTION_SIDEBAR_KEYS: Array<{
  id: "gnome-apps" | "kde-apps";
  label: string;
  icon: React.ReactNode;
}> = [
  { id: "gnome-apps", label: "GNOME", icon: <LayersIcon className="size-4" /> },
  { id: "kde-apps", label: "KDE", icon: <Code2Icon className="size-4" /> },
];

const GENRE_SIDEBAR_KEYS: Array<{
  id: ApplicationsCategory;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: "Games", label: "Games", icon: <Gamepad2Icon className="size-4" /> },
  { id: "Graphics", label: "Graphics", icon: <PaletteIcon className="size-4" /> },
  { id: "Development", label: "Development", icon: <Code2Icon className="size-4" /> },
  { id: "Productivity", label: "Productivity", icon: <BriefcaseIcon className="size-4" /> },
  { id: "Multimedia", label: "Multimedia", icon: <MusicIcon className="size-4" /> },
  { id: "Science", label: "Science", icon: <FlaskConicalIcon className="size-4" /> },
  { id: "Utilities", label: "Utilities", icon: <WrenchIcon className="size-4" /> },
];

const NAV_ITEM_IDS = [
  ...PRIMARY_SIDEBAR_KEYS,
  ...COLLECTION_SIDEBAR_KEYS,
  ...GENRE_SIDEBAR_KEYS,
].map((item) => item.id);

const GNOME_IDS = new Set(
  COLLECTION_APPS.filter(
    (entry) => entry.collection === "core-apps" || entry.collection === "circle-apps",
  ).map((entry) => entry.appId),
);

const KDE_IDS = new Set(
  COLLECTION_APPS.filter((entry) => entry.collection === "kde-apps").map((entry) => entry.appId),
);

const FlatpakRow = React.memo(function FlatpakRow({
  item,
  selected,
  busy,
  hasUpdate,
  isFirst,
  style,
  onSelect,
  onInstall,
  onOpen,
  onUpdate,
  onUninstall,
}: {
  item: FlatpakCatalogItem;
  selected: boolean;
  busy: boolean;
  hasUpdate: boolean;
  isFirst?: boolean;
  style?: React.CSSProperties;
  onSelect: (id: string) => void;
  onInstall: (item: FlatpakCatalogItem) => void;
  onOpen: (item: FlatpakCatalogItem) => void;
  onUpdate: (appId: string) => void;
  onUninstall: (item: FlatpakCatalogItem) => void;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger>
        <div
          role="button"
          tabIndex={0}
          data-selected={selected ? "true" : undefined}
          data-first={isFirst ? "true" : undefined}
          style={style}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(item.id);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (item.installed) onOpen(item);
            else onInstall(item);
          }}
          onContextMenu={() => onSelect(item.id)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSelect(item.id);
          }}
          className={`piloti-apps-row${style ? " piloti-apps-row-virtual" : ""}`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <FlatpakAppIcon
              url={item.iconUrl}
              title={item.title}
              className="size-10"
            />
            <div className="min-w-0">
              <div className="piloti-apps-row-title">{item.title}</div>
              <p className="piloti-apps-row-subtitle">{item.subtitle}</p>
            </div>
          </div>

          <div
            className="flex shrink-0 items-center gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            {hasUpdate && (
              <button
                type="button"
                title={_("Update")}
                aria-label={_("Update")}
                disabled={busy}
                data-tone="accent"
                onClick={() => onUpdate(item.appId)}
                className="piloti-apps-icon-btn"
              >
                <RefreshCwIcon className="size-3.5" />
              </button>
            )}
            {item.installed ? (
              <>
                <button
                  type="button"
                  title={_("Uninstall")}
                  aria-label={_("Uninstall")}
                  disabled={busy}
                  data-tone="danger"
                  onClick={() => onUninstall(item)}
                  className="piloti-apps-icon-btn"
                >
                  <XIcon className="size-3.5" />
                </button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => onOpen(item)}
                >
                  {_("Open")}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => onInstall(item)}
              >
                {_("Install")}
              </Button>
            )}
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {item.installed ? (
          <>
            <ContextMenuItem onClick={() => onOpen(item)}>
              {_("Open")}
            </ContextMenuItem>
            {hasUpdate && (
              <ContextMenuItem onClick={() => onUpdate(item.appId)}>
                {_("Update")}
              </ContextMenuItem>
            )}
            <ContextMenuItem onClick={() => onUninstall(item)}>
              {_("Uninstall")}
            </ContextMenuItem>
          </>
        ) : (
          <ContextMenuItem onClick={() => onInstall(item)}>
            {_("Install")}
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
});

export function ApplicationsApp({
  host,
  windowId,
  initialPayload,
}: ApplicationsAppProps & { host: ApplicationsHost }) {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const { refreshApps } = host.useApps();
  const { launchApp, notify } = host.useActions();

  const [category, setCategory] = React.useState<ApplicationsCategory>("all");
  const [query, setQuery] = React.useState("");
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [sortMode, setSortMode] = React.useState<SortMode>("default");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const sidebarRef = React.useRef<HTMLElement | null>(null);
  const mainRef = React.useRef<HTMLElement | null>(null);

  const [popularLoaded, setPopularLoaded] = React.useState(false);
  const [catalogSyncVersion, setCatalogSyncVersion] = React.useState(0);
  const [flatpakCaps, setFlatpakCaps] = React.useState<FlatpakCapabilities>(INITIAL_FLATPAK_CAPS);
  const [installedEntries, setInstalledEntries] = React.useState<FlatpakAppEntry[]>([]);
  const [searchResults, setSearchResults] = React.useState<FlatpakAppEntry[] | null>(null);
  const [flatpakUpdates, setFlatpakUpdates] = React.useState<FlatpakUpdateEntry[]>(() =>
    systemServices ? [] : DEMO_FLATPAK_UPDATES,
  );
  const [aptUpdates, setAptUpdates] = React.useState<AptUpdatePackage[]>([]);

  // Demo-mode simulated installs persisted in the single store-meta ini/json state.
  const [demoInstalledIds, setDemoInstalledIds] = React.useState<string[]>(() => {
    if (systemServices) return [];
    const saved = readVfsStateJson<{ fakeInstalledAppIds?: string[] }>(
      VFS_STATE_PATHS.appStoreMeta,
    );
    return Array.isArray(saved?.fakeInstalledAppIds)
      ? saved.fakeInstalledAppIds.filter((id) => id.startsWith("flatpak:")).map((id) => id.slice("flatpak:".length))
      : ["org.gnome.Calculator", "io.bassi.Amberol"];
  });

  const [activeOp, setActiveOp] = React.useState<ActiveOperation | null>(null);
  const [progressExpanded, setProgressExpanded] = React.useState(false);
  const progressExpandedRef = React.useRef(false);
  progressExpandedRef.current = progressExpanded;

  const busyRef = React.useRef(false);
  const abortRef = React.useRef<AbortController | null>(null);
  const logSeqRef = React.useRef(1);
  const isBusy = activeOp?.status === "running";

  const [permissions, setPermissions] = React.useState<FlatpakPermissionsState | null>(null);
  const [appDetails, setAppDetails] = React.useState<FlatpakAppDetails | null>(null);
  const [mimeFilter, setMimeFilter] = React.useState<{
    mimeType: string;
    loading: boolean;
    apps: FlatpakAppEntry[];
  } | null>(null);
  const [appPermsMap, setAppPermsMap] = React.useState<AppPermissionsMap>(() =>
    readAppPermissionsMap(),
  );

  const toggleAppPerm = React.useCallback(
    (appId: string, key: "notifications" | "search", checked: boolean) => {
      setAppPermsMap((prev) => {
        const current = getAppSecurityPrefs(appId, prev);
        const next: AppPermissionsMap = {
          ...prev,
          [appId]: { ...current, [key]: checked },
        };
        writeAppPermissionsMap(next);
        return next;
      });
    },
    [],
  );

  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [category, query]);

  React.useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    void loadPopularFlathubHits(piloti).then(() => {
      if (!alive) return;
      setPopularLoaded(true);
      void syncFlathubCatalog(piloti, { signal: controller.signal })
        .then((res) => {
          if (alive && res.updated) setCatalogSyncVersion((v) => v + 1);
        })
        .catch(() => undefined);
    });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [piloti]);

  const refreshInstalled = React.useCallback(async () => {
    if (!systemServices) return;
    const list = await listInstalledFlatpaks(piloti);
    setInstalledEntries(list);
  }, [piloti, systemServices]);

  const refreshUpdatesList = React.useCallback(async () => {
    if (!systemServices) return;
    const [updates, apt] = await Promise.all([
      listFlatpakUpdates(piloti),
      listAptUpdates(piloti),
    ]);
    setFlatpakUpdates(updates);
    setAptUpdates(apt);
  }, [piloti, systemServices]);

  React.useEffect(() => {
    if (!systemServices) return;
    let alive = true;
    void (async () => {
      const caps = await probeFlatpakCapabilities(piloti);
      if (!alive) return;
      setFlatpakCaps(caps);
      const aptPromise = listAptUpdates(piloti);
      if (!caps.available) {
        const apt = await aptPromise;
        if (alive) setAptUpdates(apt);
        return;
      }
      const [installed, updates, apt] = await Promise.all([
        listInstalledFlatpaks(piloti),
        listFlatpakUpdates(piloti),
        aptPromise,
      ]);
      if (!alive) return;
      setInstalledEntries(installed);
      setFlatpakUpdates(updates);
      setAptUpdates(apt);
    })();
    return () => {
      alive = false;
    };
  }, [piloti, systemServices]);

  // Sync Dock badge count and live progress bar.
  React.useEffect(() => {
    setXdgAppBadgeCount("applications", flatpakUpdates.length + aptUpdates.length);
  }, [aptUpdates.length, flatpakUpdates.length]);

  React.useEffect(() => {
    if (activeOp && activeOp.status === "running") {
      setXdgAppProgress(
        "applications",
        activeOp.progress === null ? null : activeOp.progress / 100,
      );
    } else {
      setXdgAppProgress("applications", undefined);
    }
    return () => {
      setXdgAppProgress("applications", undefined);
    };
  }, [activeOp]);

  // Debounced Flathub / flatpak CLI search.
  React.useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const installedSet = new Set(
        systemServices
          ? installedEntries.map((e) => e.appId)
          : demoInstalledIds,
      );
      void searchFlatpaks(piloti, trimmed, installedSet, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) setSearchResults(res);
        })
        .catch(() => undefined);
    }, 240);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [demoInstalledIds, installedEntries, piloti, query, systemServices]);

  const installedSet = React.useMemo(
    () =>
      new Set(
        systemServices
          ? installedEntries.map((e) => e.appId)
          : demoInstalledIds,
      ),
    [demoInstalledIds, installedEntries, systemServices],
  );

  const updateByAppId = React.useMemo(() => {
    const map = new Map<string, FlatpakUpdateEntry>();
    for (const upd of flatpakUpdates) map.set(upd.appId, upd);
    return map;
  }, [flatpakUpdates]);

  const catalogItems = React.useMemo<FlatpakCatalogItem[]>(() => {
    void popularLoaded;
    void catalogSyncVersion;
    const byAppId = new Map<string, FlatpakAppEntry>();

    for (const col of COLLECTION_APPS) {
      byAppId.set(col.appId, {
        appId: col.appId,
        name: col.name,
        description: col.description,
        iconUrl: col.iconUrl,
        mainCategories: col.mainCategories,
        origin: "flathub",
        installed: installedSet.has(col.appId),
      });
    }

    for (const pop of getPopularFlathubApps(installedSet)) {
      const prev = byAppId.get(pop.appId);
      byAppId.set(pop.appId, prev ? { ...prev, ...pop, installed: installedSet.has(pop.appId) } : pop);
    }

    for (const inst of installedEntries) {
      const prev = byAppId.get(inst.appId);
      byAppId.set(inst.appId, {
        ...prev,
        ...inst,
        iconUrl: inst.iconUrl ?? prev?.iconUrl ?? flathubIconUrl(inst.appId),
        description: inst.description ?? prev?.description,
        mainCategories: inst.mainCategories ?? prev?.mainCategories,
        installed: true,
      });
    }

    if (searchResults) {
      for (const hit of searchResults) {
        const prev = byAppId.get(hit.appId);
        byAppId.set(hit.appId, {
          ...prev,
          ...hit,
          iconUrl: hit.iconUrl ?? prev?.iconUrl ?? flathubIconUrl(hit.appId),
          installed: installedSet.has(hit.appId),
        });
      }
    }

    return Array.from(byAppId.values()).map((entry) => ({
      id: `flatpak:${entry.appId}`,
      appId: entry.appId,
      title: entry.name,
      subtitle: entry.description || entry.appId,
      category: classifyFlatpakCategory(entry.mainCategories),
      installed: installedSet.has(entry.appId),
      version: entry.version,
      origin: entry.origin || "flathub",
      installation: entry.installation,
      iconUrl: entry.iconUrl || flathubIconUrl(entry.appId),
      mainCategories: entry.mainCategories,
      flatpak: entry,
    }));
  }, [catalogSyncVersion, installedEntries, installedSet, popularLoaded, searchResults]);

  const filteredItems = React.useMemo(() => {
    if (mimeFilter) {
      return mimeFilter.apps.map((entry) => {
        const installed = installedSet.has(entry.appId);
        return {
          id: `flatpak:${entry.appId}`,
          appId: entry.appId,
          title: entry.name,
          subtitle: entry.description || entry.appId,
          category: classifyFlatpakCategory(entry.mainCategories),
          origin: entry.origin || "flathub",
          version: entry.version,
          installed,
          installation: entry.installation,
          iconUrl: entry.iconUrl || flathubIconUrl(entry.appId),
          mainCategories: entry.mainCategories,
          flatpak: entry,
        } satisfies FlatpakCatalogItem;
      });
    }
    const q = query.trim().toLowerCase();
    const list = catalogItems.filter((item) => {
      if (category === "installed" && !item.installed) return false;
      if (category === "gnome-apps" && !GNOME_IDS.has(item.appId)) return false;
      if (category === "kde-apps" && !KDE_IDS.has(item.appId)) return false;
      if (
        category !== "all" &&
        category !== "installed" &&
        category !== "updates" &&
        category !== "gnome-apps" &&
        category !== "kde-apps" &&
        item.category !== category
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.appId.toLowerCase().includes(q)
      );
    });

    if (sortMode === "default") return list;
    return [...list].sort((a, b) => {
      if (sortMode === "installed") {
        if (a.installed !== b.installed) return a.installed ? -1 : 1;
      } else if (sortMode === "category") {
        const cmp = a.category.localeCompare(b.category);
        if (cmp !== 0) return cmp;
      }
      return a.title.localeCompare(b.title);
    });
  }, [catalogItems, category, installedSet, mimeFilter, query, sortMode]);

  const featuredItems = React.useMemo(() => {
    const withIcons = catalogItems.filter((item) => Boolean(item.iconUrl));
    return withIcons.slice(0, 8);
  }, [catalogItems]);

  const selectedItem = React.useMemo(
    () => (selectedId ? catalogItems.find((item) => item.id === selectedId) ?? null : null),
    [catalogItems, selectedId],
  );

  // Load permissions and app details when InfoPane is shown.
  const infoPane = useInfoPane("applications-info");
  const selectItem = React.useCallback(
    (id: string | null) => {
      setSelectedId(id);
      if (id) infoPane.setOpen(true);
    },
    [infoPane],
  );
  const selectedAppId = selectedItem?.appId;
  const selectedInstalled = selectedItem?.installed;
  const selectedOrigin = selectedItem?.origin;
  React.useEffect(() => {
    if (!infoPane.open || !selectedAppId) {
      setAppDetails(null);
      setPermissions(null);
      return;
    }
    let alive = true;
    void getFlatpakAppDetails(
      piloti,
      selectedAppId,
      Boolean(selectedInstalled),
      selectedOrigin,
    ).then((details) => {
      if (alive) setAppDetails(details);
    });
    if (systemServices && selectedInstalled) {
      void getFlatpakPermissions(piloti, selectedAppId).then((perms) => {
        if (alive) setPermissions(perms);
      });
    } else {
      setPermissions(null);
    }
    return () => {
      alive = false;
    };
  }, [
    infoPane.open,
    piloti,
    selectedAppId,
    selectedInstalled,
    selectedOrigin,
    systemServices,
  ]);

  // Helper to run an exclusive streaming Flatpak command cleanly.
  const startOperation = React.useCallback(
    async ({
      id,
      appName,
      kind,
      command,
      initialStatus,
      run,
      onSuccess,
      successNotify,
      errorNotify,
    }: {
      id: string;
      appName?: string;
      kind: OperationKind;
      command: string;
      initialStatus: string;
      run: (
        pushLine: (line: string, progress: number | null, stream?: "stdout" | "stderr") => void,
        signal: AbortSignal,
      ) => Promise<{ ok: boolean; canceled?: boolean; error?: string }>;
      onSuccess?: () => Promise<void> | void;
      successNotify?: { summary: string; body: string };
      errorNotify?: { summary: string; fallbackBody: string };
    }) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setXdgAppUrgent("applications", false);

      const controller = new AbortController();
      abortRef.current = controller;

      const nextLog = (text: string, stream: OperationLogLine["stream"]): OperationLogLine => ({
        id: logSeqRef.current++,
        text,
        stream,
      });

      setActiveOp({
        id,
        appName,
        kind,
        command,
        status: "running",
        progress: null,
        statusMessage: initialStatus,
        logs: [nextLog(`$ ${command}`, "cmd")],
      });

      const pushLine = (
        rawLine: string,
        progress: number | null,
        stream: "stdout" | "stderr" = "stdout",
      ) => {
        const msg = formatFlatpakStatusMessage(rawLine) || rawLine;
        setActiveOp((prev) => {
          if (!prev || prev.id !== id) return prev;
          const appended = [...prev.logs, nextLog(rawLine, stream)];
          const logs =
            appended.length > MAX_OPERATION_LOG_LINES
              ? appended.slice(appended.length - MAX_OPERATION_LOG_LINES)
              : appended;
          return {
            ...prev,
            progress: progress !== null ? progress : prev.progress,
            statusMessage: msg,
            logs,
          };
        });
      };

      try {
        const res = await run(pushLine, controller.signal);
        if (abortRef.current === controller) abortRef.current = null;

        if (res.canceled) {
          setActiveOp((prev) =>
            prev && prev.id === id
              ? {
                  ...prev,
                  status: "canceled",
                  statusMessage: _("Operation canceled"),
                  logs: [...prev.logs, nextLog(_("Operation canceled"), "stderr")],
                }
              : prev,
          );
          if (!progressExpandedRef.current) setActiveOp(null);
          return;
        }

        if (res.ok) {
          await onSuccess?.();
          if (successNotify) {
            notify({ appName: "Applications", ...successNotify });
          }
          setActiveOp((prev) =>
            prev && prev.id === id
              ? {
                  ...prev,
                  status: "done",
                  progress: 100,
                  statusMessage: _("Done"),
                }
              : prev,
          );
          if (!progressExpandedRef.current) setActiveOp(null);
        } else {
          const errMsg = res.error || errorNotify?.fallbackBody || _("Command failed");
          setActiveOp((prev) =>
            prev && prev.id === id
              ? {
                  ...prev,
                  status: "error",
                  statusMessage: errMsg,
                  logs: [...prev.logs, nextLog(errMsg, "stderr")],
                }
              : prev,
          );
          setProgressExpanded(true);
          if (errorNotify) {
            notify({
              appName: "Applications",
              summary: errorNotify.summary,
              body: errMsg,
              urgency: "critical",
            });
          }
        }
      } finally {
        busyRef.current = false;
      }
    },
    [notify],
  );

  const handleCancelOperation = React.useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const persistDemoInstalled = React.useCallback((nextIds: string[]) => {
    const saved =
      readVfsStateJson<{ fakeInstalledAppIds?: string[]; fakeRemovedAppIds?: string[] }>(
        VFS_STATE_PATHS.appStoreMeta,
      ) ?? {};
    const nonFlatpak = (saved.fakeInstalledAppIds ?? []).filter((id) => !id.startsWith("flatpak:"));
    writeVfsStateJson(VFS_STATE_PATHS.appStoreMeta, {
      ...saved,
      fakeInstalledAppIds: [...nonFlatpak, ...nextIds.map((id) => `flatpak:${id}`)],
    });
  }, []);

  const handleInstall = React.useCallback(
    (item: FlatpakCatalogItem) => {
      setSelectedId(item.id);
      const remote = item.origin || "flathub";
      const command = `flatpak install --user -y ${remote} ${item.appId}`;
      void startOperation({
        id: `install:${item.appId}`,
        appName: item.title,
        kind: "installing",
        command,
        initialStatus: _("Looking for matches…"),
        run: async (pushLine, signal) => {
          if (!systemServices) {
            return runSimulatedFlatpakStream(
              [
                { delayMs: 250, line: `Looking for matches in ${remote}…`, progress: 10 },
                { delayMs: 300, line: `Installing runtime dependencies 1/2…`, progress: 35 },
                { delayMs: 350, line: `Downloading ${item.appId} (68%)`, progress: 68 },
                { delayMs: 300, line: `Deploying ${item.appId} (95%)`, progress: 95 },
                { delayMs: 180, line: `Installation complete.`, progress: 100 },
              ],
              ({ line, progress, stream }) => pushLine(line, progress, stream),
              signal,
            );
          }
          if (remote === "flathub" && !flatpakCaps.hasUserFlathub) {
            pushLine("Adding Flathub user remote…", null);
            const added = await ensureFlathubRemote(piloti);
            if (added) setFlatpakCaps((prev) => ({ ...prev, hasFlathub: true, hasUserFlathub: true }));
          }
          return installFlatpakApp(
            piloti,
            item.appId,
            remote,
            ({ line, progress, stream }) => pushLine(line, progress, stream),
            signal,
          );
        },
        onSuccess: async () => {
          if (systemServices) {
            await Promise.all([refreshInstalled(), refreshUpdatesList()]);
            refreshApps();
          } else {
            setDemoInstalledIds((prev) => {
              const next = prev.includes(item.appId) ? prev : [...prev, item.appId];
              persistDemoInstalled(next);
              return next;
            });
          }
        },
        successNotify: { summary: _("Installed %s", item.title), body: item.appId },
        errorNotify: { summary: _("Failed to install %s", item.title), fallbackBody: _("Flatpak install failed") },
      });
    },
    [flatpakCaps.hasUserFlathub, persistDemoInstalled, piloti, refreshApps, refreshInstalled, refreshUpdatesList, startOperation, systemServices],
  );

  const handleUninstall = React.useCallback(
    (item: FlatpakCatalogItem) => {
      setSelectedId(item.id);
      const command = `flatpak uninstall -y ${item.appId}`;
      void startOperation({
        id: `uninstall:${item.appId}`,
        appName: item.title,
        kind: "removing",
        command,
        initialStatus: _("Preparing uninstall…"),
        run: async (pushLine, signal) => {
          if (!systemServices) {
            return runSimulatedFlatpakStream(
              [
                { delayMs: 250, line: `Uninstalling 1/1 ${item.appId}…`, progress: 45 },
                { delayMs: 250, line: `Pruning unused exports…`, progress: 85 },
                { delayMs: 150, line: `Uninstall complete.`, progress: 100 },
              ],
              ({ line, progress, stream }) => pushLine(line, progress, stream),
              signal,
            );
          }
          return uninstallFlatpakApp(piloti, item.appId, {
            installation: item.installation,
            signal,
            onUpdate: ({ line, progress, stream }) => pushLine(line, progress, stream),
          });
        },
        onSuccess: async () => {
          if (systemServices) {
            await Promise.all([refreshInstalled(), refreshUpdatesList()]);
            refreshApps();
          } else {
            setDemoInstalledIds((prev) => {
              const next = prev.filter((id) => id !== item.appId);
              persistDemoInstalled(next);
              return next;
            });
          }
        },
        successNotify: { summary: _("Uninstalled %s", item.title), body: item.appId },
        errorNotify: { summary: _("Failed to uninstall %s", item.title), fallbackBody: _("Flatpak uninstall failed") },
      });
    },
    [persistDemoInstalled, piloti, refreshApps, refreshInstalled, refreshUpdatesList, startOperation, systemServices],
  );

  const handleUpdateOne = React.useCallback(
    (appId: string) => {
      const command = `flatpak update -y ${appId}`;
      void startOperation({
        id: `update:${appId}`,
        kind: "updating",
        command,
        initialStatus: _("Checking updates…"),
        run: async (pushLine, signal) => {
          if (!systemServices) {
            return runSimulatedFlatpakStream(
              [
                { delayMs: 250, line: `Updating ${appId}…`, progress: 30 },
                { delayMs: 320, line: `Downloading delta (75%)`, progress: 75 },
                { delayMs: 180, line: `Update complete.`, progress: 100 },
              ],
              ({ line, progress, stream }) => pushLine(line, progress, stream),
              signal,
            );
          }
          return updateFlatpakApp(piloti, appId, {
            signal,
            onUpdate: ({ line, progress, stream }) => pushLine(line, progress, stream),
          });
        },
        onSuccess: async () => {
          if (systemServices) {
            await Promise.all([refreshInstalled(), refreshUpdatesList()]);
          } else {
            setFlatpakUpdates((prev) => prev.filter((u) => u.appId !== appId));
          }
        },
        successNotify: { summary: _("Updated %s", appId), body: _("Flatpak update complete") },
        errorNotify: { summary: _("Update failed"), fallbackBody: _("Flatpak update failed") },
      });
    },
    [piloti, refreshInstalled, refreshUpdatesList, startOperation, systemServices],
  );

  const handleUpdateAll = React.useCallback(() => {
    void startOperation({
      id: "update:all",
      kind: "updating",
      command: "flatpak update -y --noninteractive",
      initialStatus: _("Updating all applications…"),
      run: async (pushLine, signal) => {
        if (!systemServices) {
          return runSimulatedFlatpakStream(
            [
              { delayMs: 250, line: `Updating 1/2… (25%)`, progress: 25 },
              { delayMs: 320, line: `Updating 2/2… (75%)`, progress: 75 },
              { delayMs: 180, line: `Update complete.`, progress: 100 },
            ],
            ({ line, progress, stream }) => pushLine(line, progress, stream),
            signal,
          );
        }
        return updateAllFlatpaks(piloti, {
          signal,
          onUpdate: ({ line, progress, stream }) => pushLine(line, progress, stream),
        });
      },
      onSuccess: async () => {
        if (systemServices) {
          await Promise.all([refreshInstalled(), refreshUpdatesList()]);
        } else {
          setFlatpakUpdates([]);
        }
      },
      successNotify: { summary: _("Updates installed"), body: _("All Flatpak apps are up to date") },
      errorNotify: { summary: _("Update failed"), fallbackBody: _("Flatpak update failed") },
    });
  }, [piloti, refreshInstalled, refreshUpdatesList, startOperation, systemServices]);

  const handleRefreshCatalog = React.useCallback(() => {
    void startOperation({
      id: "refresh:appstream",
      kind: "refreshing",
      command: "flatpak update --appstream -y --noninteractive",
      initialStatus: _("Refreshing catalog…"),
      run: async (pushLine, signal) => {
        if (!systemServices) {
          return runSimulatedFlatpakStream(
            [
              { delayMs: 220, line: `Updating appstream data for flathub…`, progress: 50 },
              { delayMs: 200, line: `Update complete.`, progress: 100 },
            ],
            ({ line, progress, stream }) => pushLine(line, progress, stream),
            signal,
          );
        }
        return refreshFlatpakAppstream(piloti, {
          signal,
          onUpdate: ({ line, progress, stream }) => pushLine(line, progress, stream),
        });
      },
      onSuccess: async () => {
        const synced = await syncFlathubCatalog(piloti, { force: true }).catch(() => null);
        if (synced?.updated) setCatalogSyncVersion((v) => v + 1);
        if (systemServices) {
          await Promise.all([refreshInstalled(), refreshUpdatesList()]);
          refreshApps();
        }
      },
      errorNotify: { summary: _("Refresh failed"), fallbackBody: _("Could not refresh Flathub metadata") },
    });
  }, [piloti, refreshApps, refreshInstalled, refreshUpdatesList, startOperation, systemServices]);

  const handleUpgradeSystem = React.useCallback(() => {
    void startOperation({
      id: "apt:upgrade",
      appName: _("System Updates"),
      kind: "updating",
      command: "pkexec apt upgrade -y",
      initialStatus: _("Upgrading system…"),
      run: async (pushLine, signal) => {
        if (!systemServices) {
          return runSimulatedFlatpakStream(
            [
              { delayMs: 260, line: "Reading package lists…", progress: 25 },
              { delayMs: 320, line: "Upgrading system packages…", progress: 75 },
              { delayMs: 200, line: "Done.", progress: 100 },
            ],
            ({ line, progress, stream }) => pushLine(line, progress, stream),
            signal,
          );
        }
        const res = await runAptUpgrade(piloti);
        if (res.ok) pushLine("System upgrade complete.", 100, "stdout");
        return res;
      },
      onSuccess: async () => {
        if (systemServices) {
          await refreshUpdatesList();
          refreshApps();
        } else {
          setAptUpdates([]);
        }
      },
      successNotify: { summary: _("System upgraded"), body: _("All system packages are up to date") },
      errorNotify: { summary: _("Upgrade failed"), fallbackBody: _("Could not upgrade system packages") },
    });
  }, [piloti, refreshApps, refreshUpdatesList, startOperation, systemServices]);

  const handleOpen = React.useCallback(
    (item: FlatpakCatalogItem) => {
      if (systemServices) {
        launchApp(`flatpak:${item.appId}`);
        return;
      }
      notify({
        appName: "Applications",
        summary: item.title,
        body: _("Runs natively on Linux: flatpak run %s", item.appId),
      });
    },
    [launchApp, notify, systemServices],
  );

  // Handle initial payload (`appstream://...` or `install:flatpak:<path>`).
  const handledPayloadRef = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (!initialPayload || handledPayloadRef.current === initialPayload) return;
    handledPayloadRef.current = initialPayload;
    const parsed = parseFlatpakPayload(initialPayload);
    if (!parsed) return;
    if (parsed.kind === "app") {
      setMimeFilter(null);
      setCategory("all");
      setQuery(parsed.appId);
      selectItem(`flatpak:${parsed.appId}`);
      return;
    }
    if (parsed.kind === "mime") {
      const mimeType = parsed.mimeType;
      setCategory("all");
      setQuery("");
      setMimeFilter({ mimeType, loading: true, apps: [] });
      void findFlatpaksByMimeType(piloti, mimeType).then((apps) => {
        setMimeFilter({ mimeType, loading: false, apps });
        if (apps[0]) selectItem(`flatpak:${apps[0].appId}`);
      });
      return;
    }
    if (parsed.kind === "apt") {
      const pkg = parsed.packageName;
      void startOperation({
        id: `install-apt:${pkg}`,
        appName: pkg,
        kind: "installing",
        command: `pkexec apt install -y ${pkg}`,
        initialStatus: _("Installing package…"),
        run: async (pushLine, signal) => {
          if (!systemServices) {
            return runSimulatedFlatpakStream(
              [
                { delayMs: 260, line: `Reading package lists…`, progress: 30 },
                { delayMs: 280, line: `Setting up ${pkg}…`, progress: 100 },
              ],
              ({ line, progress, stream }) => pushLine(line, progress, stream),
              signal,
            );
          }
          const res = await installAptPackage(piloti, pkg);
          if (res.ok) pushLine(`Installed ${pkg}.`, 100, "stdout");
          return res;
        },
        onSuccess: async () => {
          if (systemServices) {
            await refreshUpdatesList();
            refreshApps();
          }
        },
        successNotify: { summary: _("Installed"), body: _("%s is ready to use", pkg) },
        errorNotify: { summary: _("Install failed"), fallbackBody: _("Could not install %s", pkg) },
      });
      return;
    }
    const filePath = parsed.path;
    const name = filePath.split("/").pop() || filePath;
    if (parsed.kind === "deb") {
      void startOperation({
        id: `install-deb:${filePath}`,
        appName: name,
        kind: "installing",
        command: `pkexec apt install -y ${filePath}`,
        initialStatus: _("Installing package…"),
        run: async (pushLine, signal) => {
          if (!systemServices) {
            return runSimulatedFlatpakStream(
              [
                { delayMs: 260, line: `Unpacking ${name}…`, progress: 45 },
                { delayMs: 240, line: `Setting up ${name}…`, progress: 100 },
              ],
              ({ line, progress, stream }) => pushLine(line, progress, stream),
              signal,
            );
          }
          const res = await installDebPackage(piloti, filePath);
          if (res.ok) pushLine(`Installed ${name}.`, 100, "stdout");
          return res;
        },
        onSuccess: async () => {
          if (systemServices) {
            await refreshUpdatesList();
            refreshApps();
          }
        },
        successNotify: { summary: _("Installed"), body: _("%s is ready to use", name) },
        errorNotify: { summary: _("Install failed"), fallbackBody: _("Could not install %s", name) },
      });
      return;
    }
    void startOperation({
      id: `install-file:${filePath}`,
      appName: name,
      kind: "installing",
      command: `flatpak install --user -y ${filePath}`,
      initialStatus: _("Inspecting Flatpak file…"),
      run: async (pushLine, signal) => {
        if (!systemServices) {
          return runSimulatedFlatpakStream(
            [
              { delayMs: 260, line: `Reading ${name}…`, progress: 30 },
              { delayMs: 300, line: `Installing package (80%)`, progress: 80 },
              { delayMs: 180, line: `Installation complete.`, progress: 100 },
            ],
            ({ line, progress, stream }) => pushLine(line, progress, stream),
            signal,
          );
        }
        return installFlatpakFile(piloti, filePath, {
          signal,
          onUpdate: ({ line, progress, stream }) => pushLine(line, progress, stream),
        });
      },
      onSuccess: async () => {
        if (systemServices) {
          await Promise.all([refreshInstalled(), refreshUpdatesList()]);
          refreshApps();
        }
      },
      successNotify: { summary: _("Installed %s", name), body: filePath },
      errorNotify: { summary: _("Failed to install %s", name), fallbackBody: _("Flatpak file install failed") },
    });
  }, [initialPayload, piloti, refreshApps, refreshInstalled, refreshUpdatesList, selectItem, startOperation, systemServices]);

  // Menu commands integration (`piloti:app-action` + `publishWindowMenuState`).
  React.useEffect(() => {
    if (!windowId) return;
    publishWindowMenuState(windowId, {
      "applications:sort-default": { checked: sortMode === "default" },
      "applications:sort-name": { checked: sortMode === "name" },
      "applications:sort-category": { checked: sortMode === "category" },
      "applications:sort-installed": { checked: sortMode === "installed" },
      "applications:refresh": { disabled: isBusy },
    });
  }, [isBusy, sortMode, windowId]);

  React.useEffect(() => {
    const onAction = (e: Event) => {
      const detail = (e as CustomEvent<{ windowId?: string; actionId?: string }>).detail;
      if (!detail?.actionId) return;
      if (detail.windowId && detail.windowId !== windowId) return;
      if (detail.actionId.startsWith("piloti:open-path:")) {
        const parsed = parseFlatpakPayload(detail.actionId.slice("piloti:open-path:".length));
        if (parsed?.kind === "app") {
          setCategory("all");
          setQuery(parsed.appId);
          selectItem(`flatpak:${parsed.appId}`);
        }
        return;
      }
      switch (detail.actionId) {
        case "applications:sort-default":
          setSortMode("default");
          break;
        case "applications:sort-name":
          setSortMode("name");
          break;
        case "applications:sort-category":
          setSortMode("category");
          break;
        case "applications:sort-installed":
          setSortMode("installed");
          break;
        case "applications:refresh":
          handleRefreshCatalog();
          break;
      }
    };
    window.addEventListener("piloti:app-action", onAction);
    return () => window.removeEventListener("piloti:app-action", onAction);
  }, [handleRefreshCatalog, selectItem, windowId]);

  const {
    highlightedId,
    onSidebarKeyDown,
    onSidebarKeyUp,
    onContentKeyDown,
  } = useSidebarKeyboardNav({
    itemIds: NAV_ITEM_IDS,
    activeId: category,
    onActivate: (id) => setCategory(id),
    sidebarRef,
    contentRef: mainRef,
  });

  const sidebarItems = React.useMemo<SidebarItem[]>(() => {
    const allEntries = [
      ...PRIMARY_SIDEBAR_KEYS,
      ...COLLECTION_SIDEBAR_KEYS,
      ...GENRE_SIDEBAR_KEYS,
    ];
    const firstSep = PRIMARY_SIDEBAR_KEYS.length - 1;
    const secondSep = PRIMARY_SIDEBAR_KEYS.length + COLLECTION_SIDEBAR_KEYS.length - 1;
    return allEntries.map((entry, idx) => ({
      id: entry.id,
      label: _(entry.label),
      icon: entry.icon,
      selected: highlightedId === entry.id,
      onClick: () => setCategory(entry.id),
      badge:
        entry.id === "updates" && flatpakUpdates.length > 0
          ? flatpakUpdates.length
          : undefined,
      separatorAfter: idx === firstSep || idx === secondSep,
    }));
  }, [flatpakUpdates.length, highlightedId]);

  const rowVirtualizer = useVirtualizer({
    count: category === "updates" ? 0 : filteredItems.length,
    getScrollElement: () => mainRef.current,
    estimateSize: () => 62,
    overscan: 8,
    getItemKey: (index) => filteredItems[index]?.id ?? index,
  });
  const selectedUpdate = selectedItem ? updateByAppId.get(selectedItem.appId) : undefined;

  return (
    <AppSplitView
      title={_("Applications")}
      sidebarItems={sidebarItems}
      sidebarWidthClass="w-44"
      sidebarId="applications-sidebar"
      compactBreakpoint={580}
      sidebarRef={sidebarRef}
      onSidebarKeyDown={onSidebarKeyDown}
      onSidebarKeyUp={onSidebarKeyUp}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "f") {
          e.preventDefault();
          setSearchOpen(true);
          requestAnimationFrame(() => searchInputRef.current?.focus());
        }
      }}
      header={
        <HeaderBar>
          <HeaderBar.Start>
            <div className="flex items-center gap-2 px-2">
              <HeaderHeading>
                {_(CATEGORY_LABELS[category])}
              </HeaderHeading>
              {isBusy && (
                <Loader2Icon
                  className="size-4 animate-spin opacity-70"
                  aria-label={_("Loading…")}
                />
              )}
            </div>
          </HeaderBar.Start>
          <HeaderBar.End>
            <HeaderSearch
              open={category !== "updates" && searchOpen}
              onOpenChange={setSearchOpen}
              query={query}
              onQueryChange={setQuery}
              inputRef={searchInputRef}
            />
            <InfoPaneToggle pane={infoPane} />
          </HeaderBar.End>
        </HeaderBar>
      }
      rightPane={
        <InfoPane pane={infoPane}>
          {selectedItem ? (
            <div className="flex flex-col gap-4">
              <InfoPaneHeader
                icon={
                  <FlatpakAppIcon
                    url={selectedItem.iconUrl}
                    title={selectedItem.title}
                    className="size-16"
                  />
                }
                title={selectedItem.title}
                subtitle={selectedItem.subtitle}
                detail={
                  selectedUpdate?.version
                    ? _("Update available: %s", selectedUpdate.version)
                    : undefined
                }
              >
                {!selectedItem.installed ? (
                  <Button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleInstall(selectedItem)}
                  >
                    {_("Install")}
                  </Button>
                ) : (
                  <>
                    {selectedUpdate ? (
                      <Button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUpdateOne(selectedItem.appId)}
                      >
                        {_("Update")}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => handleOpen(selectedItem)}
                      >
                        {_("Open")}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={isBusy}
                      onClick={() => handleUninstall(selectedItem)}
                    >
                      {_("Uninstall")}
                    </Button>
                  </>
                )}
              </InfoPaneHeader>

              <InfoPaneRows>
                <InfoPaneRow label={_("Category")} value={_(selectedItem.category)} />
                <InfoPaneRow
                  label={_("Platform")}
                  value={
                    appDetails?.arch
                      ? `Flatpak · ${appDetails.arch}`
                      : "Flatpak"
                  }
                />
                {appDetails?.runtime && (
                  <InfoPaneRow
                    label={_("Runtime")}
                    value={appDetails.runtime}
                    title={appDetails.runtime}
                  />
                )}
                {(appDetails?.installedSize || appDetails?.downloadSize) && (
                  <InfoPaneRow
                    label={_("Size")}
                    value={appDetails.installedSize ?? appDetails.downloadSize}
                  />
                )}
                <InfoPaneRow label={_("Remote")} value={selectedItem.origin} />
                <InfoPaneRow
                  label={_("ID")}
                  value={selectedItem.appId}
                  title={selectedItem.appId}
                />
                {selectedItem.version && (
                  <InfoPaneRow label={_("Version")} value={selectedItem.version} />
                )}
                <InfoPaneRow
                  label={_("Status")}
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      {isBusy && activeOp?.id.includes(selectedItem.appId) && (
                        <Loader2Icon className="size-3 animate-spin" />
                      )}
                      {selectedItem.installed ? _("Installed") : _("Available")}
                    </span>
                  }
                />
                <InfoPaneRow
                  label="Flathub"
                  value={
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-auto px-1.5 py-0.5 text-xs"
                      onClick={() =>
                        launchApp("browser", {
                          payload: `https://flathub.org/apps/${encodeURIComponent(selectedItem.appId)}`,
                        })
                      }
                    >
                      {_("Open")}
                      <ExternalLinkIcon className="ml-1 size-3" />
                    </Button>
                  }
                />
                {appDetails?.homepage && (
                  <InfoPaneRow
                    label={_("Website")}
                    value={
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-auto px-1.5 py-0.5 text-xs"
                        title={appDetails.homepage}
                        onClick={() =>
                          launchApp("browser", { payload: appDetails.homepage })
                        }
                      >
                        {_("Open")}
                        <ExternalLinkIcon className="ml-1 size-3" />
                      </Button>
                    }
                  />
                )}
              </InfoPaneRows>

              {selectedItem.installed && (
                <InfoPaneSection title={_("Permissions")} defaultOpen={false}>
                  <InfoPaneSwitchRow
                    label={_("Notifications")}
                    checked={getAppSecurityPrefs(selectedItem.appId, appPermsMap).notifications}
                    onChange={(checked) =>
                      toggleAppPerm(selectedItem.appId, "notifications", checked)
                    }
                  />
                  <InfoPaneSwitchRow
                    label={_("Show in Search")}
                    checked={getAppSecurityPrefs(selectedItem.appId, appPermsMap).search}
                    onChange={(checked) =>
                      toggleAppPerm(selectedItem.appId, "search", checked)
                    }
                  />
                  {permissions &&
                    FLATPAK_PERMISSION_DEFS.map((perm) => (
                      <InfoPaneSwitchRow
                        key={perm.key}
                        label={_(perm.label)}
                        checked={permissions[perm.key]}
                        onChange={(checked) => {
                          setPermissions((prev) =>
                            prev ? { ...prev, [perm.key]: checked } : prev,
                          );
                          void setFlatpakPermissionOverride(
                            piloti,
                            selectedItem.appId,
                            perm.key,
                            checked,
                          );
                        }}
                      />
                    ))}
                </InfoPaneSection>
              )}
            </div>
          ) : (
            <div className="ui-empty-state">
              <div className="ui-empty-state-title">{_("No selection")}</div>
              <p className="ui-empty-state-description">
                {_("%d items", filteredItems.length)}
              </p>
            </div>
          )}
        </InfoPane>
      }
      footer={
        <ProgressFooter
          operation={activeOp}
          expanded={progressExpanded}
          onToggleExpanded={() => setProgressExpanded((prev) => !prev)}
          onCancel={handleCancelOperation}
          onDismiss={() => {
            setActiveOp(null);
            setProgressExpanded(false);
          }}
        />
      }
    >
      {({ onContentScroll }) => (
        <main
          ref={mainRef}
          tabIndex={-1}
          onScroll={onContentScroll}
          onKeyDown={onContentKeyDown}
          onClick={() => setSelectedId(null)}
          className="piloti-apps-main overflow-y-auto outline-none"
        >
          {category === "updates" ? (
            <section className="piloti-apps-section">
              <div className="piloti-apps-updates-banner">
                <div className="min-w-0">
                  <div className="piloti-apps-row-title">
                    {flatpakUpdates.length === 0
                      ? _("Software is up to date")
                      : _("%d Flatpak updates available", flatpakUpdates.length)}
                  </div>
                  <p className="piloti-apps-row-subtitle">
                    {systemServices
                      ? _("Flathub user & system remotes")
                      : _("Demo preview")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isBusy}
                    onClick={handleRefreshCatalog}
                  >
                    <RefreshCwIcon className="mr-1.5 size-3.5" />
                    {_("Refresh")}
                  </Button>
                  {flatpakUpdates.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={handleUpdateAll}
                    >
                      {_("Update All")}
                    </Button>
                  )}
                </div>
              </div>

              {flatpakUpdates.length > 0 && (
                <div className="piloti-apps-list">
                  {flatpakUpdates.map((upd) => {
                    const match = catalogItems.find((item) => item.appId === upd.appId);
                    const id = `flatpak:${upd.appId}`;
                    return (
                      <div
                        key={upd.appId}
                        role="button"
                        tabIndex={0}
                        data-selected={selectedId === id ? "true" : undefined}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectItem(id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") selectItem(id);
                        }}
                        className="piloti-apps-row"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <FlatpakAppIcon
                            url={match?.iconUrl ?? flathubIconUrl(upd.appId)}
                            title={upd.name}
                            className="size-10"
                          />
                          <div className="min-w-0">
                            <div className="piloti-apps-row-title">{upd.name}</div>
                            <p className="piloti-apps-row-subtitle">
                              {upd.version ? `${upd.appId} · v${upd.version}` : upd.appId}
                            </p>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUpdateOne(upd.appId);
                          }}
                        >
                          {_("Update")}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="piloti-apps-updates-banner">
                <div className="min-w-0">
                  <div className="piloti-apps-row-title">
                    {aptUpdates.length === 0
                      ? _("System packages up to date")
                      : _("%d system updates available", aptUpdates.length)}
                  </div>
                  <p className="piloti-apps-row-subtitle">
                    {_("System Updates (APT)")}
                  </p>
                </div>
                {aptUpdates.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isBusy}
                    onClick={handleUpgradeSystem}
                  >
                    {_("Upgrade System")}
                  </Button>
                )}
              </div>
            </section>
          ) : (
            <>
              {mimeFilter && (
                <div className="piloti-apps-updates-header">
                  <span>
                    {mimeFilter.loading
                      ? _("Finding apps for %s…", mimeFilter.mimeType)
                      : _("Apps supporting %s", mimeFilter.mimeType)}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setMimeFilter(null)}
                  >
                    {_("Show All")}
                  </Button>
                </div>
              )}
              {!mimeFilter && category === "all" && !query.trim() && featuredItems.length > 0 && (
                <FeaturedBanner items={featuredItems} onSelect={selectItem} />
              )}

              {filteredItems.length === 0 ? (
                <div className="ui-empty-state">
                  <div className="ui-empty-state-icon">
                    <PackageIcon />
                  </div>
                  <div className="ui-empty-state-title">
                    {_("No applications found")}
                  </div>
                </div>
              ) : (
                <section className="piloti-apps-section">
                  <div className="piloti-apps-section-header">
                    <h2 className="piloti-apps-section-title">
                      {_("Flatpak Applications")}
                    </h2>
                    <span className="piloti-apps-badge">
                      {filteredItems.length}
                    </span>
                  </div>
                  <div
                    className="piloti-apps-list relative"
                    style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
                  >
                    {rowVirtualizer.getVirtualItems().map((vRow) => {
                      const item = filteredItems[vRow.index];
                      if (!item) return null;
                      return (
                        <FlatpakRow
                          key={item.id}
                          item={item}
                          selected={selectedId === item.id}
                          busy={isBusy}
                          hasUpdate={updateByAppId.has(item.appId)}
                          isFirst={vRow.index === 0}
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            width: "100%",
                            transform: `translateY(${vRow.start}px)`,
                          }}
                          onSelect={selectItem}
                          onInstall={handleInstall}
                          onOpen={handleOpen}
                          onUpdate={handleUpdateOne}
                          onUninstall={handleUninstall}
                        />
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      )}
    </AppSplitView>
  );
}

