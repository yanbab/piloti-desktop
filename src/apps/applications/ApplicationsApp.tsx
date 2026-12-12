import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowUpCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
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
  LayoutGridIcon,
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
import { RuntimesSection } from "@/apps/applications/RuntimesSection";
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
import { aptAdminLabel } from "@/core/apt/apt-privilege";
import { _ } from "@/core/util/i18n";
import { setXdgAppUrgent } from "@/core/xdg/xdg-badge-count";
import { publishWindowMenuState } from "@/platform/shared/app-bridge";
import {
  ensureFlathubRemote,
  findFlatpaksByMimeType,
  formatFlatpakStatusMessage,
  isFlatpakTableLine,
  getFlatpakAppDetails,
  getFlatpakPermissions,
  type FlatpakAppDetails,
  type FlatpakInstallPreview,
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
  probeFlatpakInstallRequirements,
  refreshFlatpakAppstream,
  runAptUpdateAndFlatpakRefresh,
  runAptUpgrade,
  hasFullFlathubCatalog,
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
import { HeaderBar, HeaderHeading, HeaderNote } from "@/ui/components/elements/header-bar";
import { AppSplitView, type SidebarItem } from "@/ui/components/elements/split-view";
import { Button } from "@/ui/components/ui/button";
import { Checkbox } from "@/ui/components/ui/checkbox";
import { ConfirmDialog } from "@/ui/components/ui/confirm-dialog";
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
  { id: "discover", label: "Discover", icon: <SparklesIcon className="size-4" /> },
  { id: "all", label: "All", icon: <LayoutGridIcon className="size-4" /> },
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

const activityLabel = (kind: OperationKind): string =>
  kind === "removing" ? _("Removing…") : kind === "updating" ? _("Updating…") : _("Installing…");

const FlatpakRow = React.memo(function FlatpakRow({
  item,
  selected,
  busy,
  activity,
  hasUpdate,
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
  /** What is being done to this app now. */
  activity?: OperationKind;
  hasUpdate: boolean;
  style?: React.CSSProperties;
  onSelect: (id: string) => void;
  onInstall: (item: FlatpakCatalogItem) => void;
  onOpen: (item: FlatpakCatalogItem) => void;
  onUpdate: (appId: string) => void;
  onUninstall: (item: FlatpakCatalogItem) => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      data-selected={selected ? "true" : undefined}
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
        {activity ? (
          <Button type="button" size="sm" variant="secondary" disabled>
            {activityLabel(activity)}
          </Button>
        ) : (
          <>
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
          </>
        )}
      </div>
    </div>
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
  const { launchApp, notify, setBadgeCount, setProgress } = host.useActions();

  const [category, setCategory] = React.useState<ApplicationsCategory>("discover");
  const [query, setQuery] = React.useState("");
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [sortMode, setSortMode] = React.useState<SortMode>("popularity");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [deleteDataChoice, setDeleteDataChoice] = React.useState<boolean>(() => {
    const saved = readVfsStateJson<{ deleteDataOnUninstall?: boolean }>(VFS_STATE_PATHS.appStoreMeta);
    return Boolean(saved?.deleteDataOnUninstall);
  });
  const [confirmUninstall, setConfirmUninstall] = React.useState<{
    item: FlatpakCatalogItem;
    deleteData: boolean;
  } | null>(null);
  const [confirmInstall, setConfirmInstall] = React.useState<{
    item: FlatpakCatalogItem;
    preview: FlatpakInstallPreview;
  } | null>(null);
  const [expandedFlatpakUpdates, setExpandedFlatpakUpdates] = React.useState<Record<string, boolean>>({});
  const [aptExpanded, setAptExpanded] = React.useState(false);

  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const sidebarRef = React.useRef<HTMLElement | null>(null);
  const mainRef = React.useRef<HTMLElement | null>(null);

  const [popularLoaded, setPopularLoaded] = React.useState(false);
  const [catalogSyncVersion, setCatalogSyncVersion] = React.useState(0);
  /** While the full catalog is not there: the list is the short one. */
  const [catalogState, setCatalogState] = React.useState<"downloading" | "failed" | null>(null);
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

  const [probingInstall, setProbingInstall] = React.useState(false);
  const busyRef = React.useRef(false);
  /** Ends with the last operation asked for: they run one after the other. */
  const lastOperationRef = React.useRef<Promise<void>>(Promise.resolve());
  const abortRef = React.useRef<AbortController | null>(null);
  const logSeqRef = React.useRef(1);
  /** The app `activeOp` is about: listed as installed meanwhile, to follow it. */
  const [activeItem, setActiveItem] = React.useState<FlatpakCatalogItem | null>(null);
  const runningItem = activeOp?.status === "running" ? activeItem : null;
  const isBusy = activeOp?.status === "running" || probingInstall;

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
      setCatalogState(hasFullFlathubCatalog() ? null : "downloading");
      void syncFlathubCatalog(piloti, { signal: controller.signal })
        .then((res) => {
          if (alive && res.updated) setCatalogSyncVersion((v) => v + 1);
        })
        .catch(() => undefined)
        .then(() => {
          if (alive) setCatalogState(hasFullFlathubCatalog() ? null : "failed");
        });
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
    setBadgeCount(flatpakUpdates.length + aptUpdates.length);
  }, [aptUpdates.length, flatpakUpdates.length, setBadgeCount]);

  React.useEffect(() => {
    if (activeOp && activeOp.status === "running") {
      setProgress(activeOp.progress === null ? null : activeOp.progress / 100);
    } else {
      setProgress(undefined);
    }
    return () => {
      setProgress(undefined);
    };
  }, [activeOp, setProgress]);

  // Debounced Flathub / flatpak CLI search.
  React.useEffect(() => {
    const trimmed = query.trim();
    // With the whole catalog here, the list below already holds every match.
    if (!trimmed || hasFullFlathubCatalog()) {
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
  }, [catalogSyncVersion, demoInstalledIds, installedEntries, piloti, popularLoaded, query, systemServices]);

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

  // Matched once, for both the list and the sidebar's counts.
  const matchingItems = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalogItems;
    return catalogItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.appId.toLowerCase().includes(q),
    );
  }, [catalogItems, query]);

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
    // Found by a search since cleared: not in the list, but being installed.
    const all =
      runningItem && !query.trim() && !matchingItems.some((item) => item.appId === runningItem.appId)
        ? [runningItem, ...matchingItems]
        : matchingItems;
    const list = all.filter((item) => {
      if (category === "installed" && !item.installed && item.appId !== runningItem?.appId) return false;
      if (category === "gnome-apps" && !GNOME_IDS.has(item.appId)) return false;
      if (category === "kde-apps" && !KDE_IDS.has(item.appId)) return false;
      if (
        category !== "discover" &&
        category !== "all" &&
        category !== "installed" &&
        category !== "updates" &&
        category !== "gnome-apps" &&
        category !== "kde-apps" &&
        item.category !== category
      ) {
        return false;
      }
      return true;
    });

    if (sortMode === "popularity") {
      return [...list].sort((a, b) => {
        const diff = (b.flatpak.installsLastMonth ?? 0) - (a.flatpak.installsLastMonth ?? 0);
        return diff !== 0 ? diff : 0;
      });
    }
    return [...list].sort((a, b) => {
      if (sortMode === "newest") {
        const diff = (b.flatpak.addedAt ?? 0) - (a.flatpak.addedAt ?? 0);
        if (diff !== 0) return diff;
      } else if (sortMode === "updated") {
        const diff = (b.flatpak.updatedAt ?? 0) - (a.flatpak.updatedAt ?? 0);
        if (diff !== 0) return diff;
      }
      return a.title.localeCompare(b.title);
    });
  }, [category, installedSet, matchingItems, mimeFilter, query, runningItem, sortMode]);

  const queryCounts = React.useMemo(() => {
    const byCategory = new Map<string, number>();
    let installedCount = 0;
    for (const item of matchingItems) {
      if (item.installed) installedCount++;
      byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + 1);
      if (GNOME_IDS.has(item.appId)) byCategory.set("gnome-apps", (byCategory.get("gnome-apps") ?? 0) + 1);
      if (KDE_IDS.has(item.appId)) byCategory.set("kde-apps", (byCategory.get("kde-apps") ?? 0) + 1);
    }
    return {
      all: matchingItems.length,
      installed: installedCount,
      byCategory,
    };
  }, [matchingItems]);

  const discoverSections = React.useMemo(() => {
    const withIcons = catalogItems.filter((item) => Boolean(item.iconUrl));
    const popular = [...withIcons]
      .sort((a, b) => (b.flatpak.installsLastMonth ?? 0) - (a.flatpak.installsLastMonth ?? 0))
      .slice(0, 6);
    const updated = [...withIcons]
      .sort((a, b) => (b.flatpak.updatedAt ?? 0) - (a.flatpak.updatedAt ?? 0))
      .slice(0, 6);
    const newest = [...withIcons]
      .sort((a, b) => (b.flatpak.addedAt ?? 0) - (a.flatpak.addedAt ?? 0))
      .slice(0, 6);
    return {
      popular,
      updated: updated.some((i) => i.flatpak.updatedAt) ? updated : withIcons.slice(6, 12),
      newest: newest.some((i) => i.flatpak.addedAt) ? newest : withIcons.slice(12, 18),
    };
  }, [catalogItems]);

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
    // Not the previous app's while these load: a switch would change the wrong one.
    setAppDetails(null);
    setPermissions(null);
    if (!infoPane.open || !selectedAppId) return;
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
      item,
    }: {
      id: string;
      appName?: string;
      kind: OperationKind;
      command: string;
      initialStatus: string;
      run: (
        pushLine: (line: string, progress: number | null, stream?: "stdout" | "stderr", row?: string) => void,
        signal: AbortSignal,
      ) => Promise<{ ok: boolean; canceled?: boolean; error?: string }>;
      onSuccess?: () => Promise<void> | void;
      successNotify?: { summary: string; body: string; launch?: string };
      /** The app concerned, when there is one. */
      item?: FlatpakCatalogItem;
      errorNotify?: { summary: string; fallbackBody: string };
    }) => {
      // A link or a file can ask at any time: it waits for what is running.
      const turn = lastOperationRef.current;
      let done = () => {};
      lastOperationRef.current = new Promise<void>((resolve) => (done = resolve));
      await turn;
      busyRef.current = true;
      setXdgAppUrgent("applications", false);

      const controller = new AbortController();
      abortRef.current = controller;

      const nextLog = (text: string, stream: OperationLogLine["stream"]): OperationLogLine => ({
        id: logSeqRef.current++,
        text,
        stream,
      });

      setActiveItem(item ?? null);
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
        row?: string,
      ) => {
        const msg = isFlatpakTableLine(rawLine) ? "" : formatFlatpakStatusMessage(rawLine);
        setActiveOp((prev) => {
          if (!prev || prev.id !== id) return prev;
          const at = row ? prev.logs.findIndex((l) => l.row === row) : -1;
          const appended =
            at >= 0
              ? prev.logs.map((l, i) => (i === at ? { ...l, text: rawLine } : l))
              : [...prev.logs, { ...nextLog(rawLine, stream), row }];
          const logs =
            appended.length > MAX_OPERATION_LOG_LINES
              ? appended.slice(appended.length - MAX_OPERATION_LOG_LINES)
              : appended;
          return {
            ...prev,
            progress: progress !== null ? progress : prev.progress,
            statusMessage: msg || prev.statusMessage,
            logs,
          };
        });
      };

      try {
        const res = await run(pushLine, controller.signal).catch((error: unknown) => ({
          ok: false,
          canceled: false,
          error: String(error),
        }));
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
          // The work is done: a list that fails to load again must not leave it "running".
          await Promise.resolve(onSuccess?.()).catch((error: unknown) =>
            console.warn("[piloti] App Market could not refresh its lists", error),
          );
          if (successNotify) {
            notify({ appName: "App Market", ...successNotify });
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
              appName: "App Market",
              summary: errorNotify.summary,
              body: errMsg,
              urgency: "critical",
            });
          }
        }
      } finally {
        busyRef.current = false;
        done();
      }
    },
    [notify],
  );

  const handleCancelOperation = React.useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const demoInstalledRef = React.useRef(demoInstalledIds);
  const changeDemoInstalled = React.useCallback((change: (ids: string[]) => string[]) => {
    // Written here, not in a state updater: React runs those while rendering.
    const nextIds = change(demoInstalledRef.current);
    demoInstalledRef.current = nextIds;
    setDemoInstalledIds(nextIds);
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

  const performInstall = React.useCallback(
    (item: FlatpakCatalogItem) => {
      setSelectedId(item.id);
      const remote = item.origin || "flathub";
      const command = `flatpak install --user -y ${remote} ${item.appId}`;
      void startOperation({
        id: `install:${item.appId}`,
        item,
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
              ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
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
            ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
            signal,
          );
        },
        onSuccess: async () => {
          if (systemServices) {
            await Promise.all([refreshInstalled(), refreshUpdatesList()]);
            refreshApps();
          } else {
            changeDemoInstalled((prev) => (prev.includes(item.appId) ? prev : [...prev, item.appId]));
          }
        },
        successNotify: { summary: _("Installed %s", item.title), body: item.appId, launch: item.appId },
        errorNotify: { summary: _("Failed to install %s", item.title), fallbackBody: _("Flatpak install failed") },
      });
    },
    [flatpakCaps.hasUserFlathub, changeDemoInstalled, piloti, refreshApps, refreshInstalled, refreshUpdatesList, startOperation, systemServices],
  );

  const handleInstall = React.useCallback(
    async (item: FlatpakCatalogItem) => {
      if (busyRef.current || probingInstall) return;
      setSelectedId(item.id);
      if (systemServices) {
        setProbingInstall(true);
        try {
          const remote = item.origin || "flathub";
          const preview = await probeFlatpakInstallRequirements(piloti, item.appId, remote);
          if (preview?.requiresRuntime) {
            setConfirmInstall({ item, preview });
            return;
          }
        } finally {
          setProbingInstall(false);
        }
      }
      performInstall(item);
    },
    [performInstall, piloti, probingInstall, systemServices],
  );

  const performUninstall = React.useCallback(
    (item: FlatpakCatalogItem, deleteData: boolean) => {
      setSelectedId(item.id);
      const command = `flatpak uninstall -y ${deleteData ? "--delete-data " : ""}${item.appId}`;
      void startOperation({
        id: `uninstall:${item.appId}`,
        item,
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
              ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
              signal,
            );
          }
          return uninstallFlatpakApp(piloti, item.appId, {
            installation: item.installation,
            deleteData,
            signal,
            onUpdate: ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
          });
        },
        onSuccess: async () => {
          if (systemServices) {
            await Promise.all([refreshInstalled(), refreshUpdatesList()]);
            refreshApps();
          } else {
            changeDemoInstalled((prev) => prev.filter((id) => id !== item.appId));
          }
        },
        successNotify: { summary: _("Uninstalled %s", item.title), body: item.appId },
        errorNotify: { summary: _("Failed to uninstall %s", item.title), fallbackBody: _("Flatpak uninstall failed") },
      });
    },
    [changeDemoInstalled, piloti, refreshApps, refreshInstalled, refreshUpdatesList, startOperation, systemServices],
  );

  const handleUninstall = React.useCallback(
    (item: FlatpakCatalogItem) => {
      setConfirmUninstall({ item, deleteData: deleteDataChoice });
    },
    [deleteDataChoice],
  );

  // `uninstall://<id>` (Folders' Applications, right click): show the Installed
  // page with the app selected and ask for confirmation, once it is listed.
  const [pendingUninstall, setPendingUninstall] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!pendingUninstall) return;
    setCategory("installed");
    setQuery("");
    setMimeFilter(null);
    const item = catalogItems.find((candidate) => candidate.installed && candidate.appId === pendingUninstall);
    if (item) {
      selectItem(item.id);
      handleUninstall(item);
      setPendingUninstall(null);
      return;
    }
    // The installed list may still be loading.
    const timer = window.setTimeout(() => setPendingUninstall(null), 15000);
    return () => window.clearTimeout(timer);
  }, [pendingUninstall, catalogItems, selectItem, handleUninstall]);

  const handleUpdateOne = React.useCallback(
    (appId: string) => {
      const command = `flatpak update -y ${appId}`;
      const item = catalogItems.find((candidate) => candidate.appId === appId);
      void startOperation({
        id: `update:${appId}`,
        item,
        appName: item?.title,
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
              ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
              signal,
            );
          }
          return updateFlatpakApp(piloti, appId, {
            signal,
            onUpdate: ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
          });
        },
        onSuccess: async () => {
          if (systemServices) {
            await Promise.all([refreshInstalled(), refreshUpdatesList()]);
          } else {
            setFlatpakUpdates((prev) => prev.filter((u) => u.appId !== appId));
          }
        },
        successNotify: { summary: _("Updated %s", item?.title ?? appId), body: _("Flatpak update complete") },
        errorNotify: { summary: _("Update failed"), fallbackBody: _("Flatpak update failed") },
      });
    },
    [catalogItems, piloti, refreshInstalled, refreshUpdatesList, startOperation, systemServices],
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
            ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
            signal,
          );
        }
        return updateAllFlatpaks(piloti, {
          signal,
          onUpdate: ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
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
            ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
            signal,
          );
        }
        return refreshFlatpakAppstream(piloti, {
          signal,
          onUpdate: ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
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

  const handleCheckAptUpdates = React.useCallback(() => {
    void startOperation({
      id: "apt:check",
      appName: _("System Updates"),
      kind: "refreshing",
      command: aptAdminLabel("update"),
      initialStatus: _("Checking system updates…"),
      run: async (pushLine, signal) => {
        if (!systemServices) {
          return runSimulatedFlatpakStream(
            [
              { delayMs: 220, line: "Checking APT package lists…", progress: 50 },
              { delayMs: 200, line: "All packages are up to date.", progress: 100 },
            ],
            ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
            signal,
          );
        }
        const res = await runAptUpdateAndFlatpakRefresh(piloti);
        if (res.ok) pushLine("Package lists updated.", 100, "stdout");
        return res;
      },
      onSuccess: async () => {
        if (systemServices) {
          await refreshUpdatesList();
        }
      },
      errorNotify: { summary: _("Check failed"), fallbackBody: _("Could not check system updates") },
    });
  }, [piloti, refreshUpdatesList, startOperation, systemServices]);

  const handleUpgradeSystem = React.useCallback(() => {
    void startOperation({
      id: "apt:upgrade",
      appName: _("System Updates"),
      kind: "updating",
      command: aptAdminLabel("upgrade"),
      initialStatus: _("Upgrading system…"),
      run: async (pushLine, signal) => {
        if (!systemServices) {
          return runSimulatedFlatpakStream(
            [
              { delayMs: 260, line: "Reading package lists…", progress: 25 },
              { delayMs: 320, line: "Upgrading system packages…", progress: 75 },
              { delayMs: 200, line: "Done.", progress: 100 },
            ],
            ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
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
        launchApp(item.appId);
        return;
      }
      notify({
        appName: "App Market",
        summary: item.title,
        body: _("Runs natively on Linux: flatpak run %s", item.appId),
      });
    },
    [launchApp, notify, systemServices],
  );

  // What a link asks for (`appstream://…`, `apt://…`, `install:flatpak:<path>`),
  // at start or while the window is open.
  const handlePayload = React.useCallback((payload: string) => {
    const parsed = parseFlatpakPayload(payload);
    if (!parsed) return;
    if (parsed.kind === "uninstall") {
      setPendingUninstall(parsed.appId);
      return;
    }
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
              ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
              signal,
            );
          }
          return installAptPackage(
            piloti,
            pkg,
            ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
            signal,
          );
        },
        onSuccess: async () => {
          if (systemServices) {
            await refreshUpdatesList();
            refreshApps();
          }
        },
        successNotify: { summary: _("Installed %s", pkg), body: _("%s is ready to use", pkg) },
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
              ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
              signal,
            );
          }
          return installDebPackage(
            piloti,
            filePath,
            ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
            signal,
          );
        },
        onSuccess: async () => {
          if (systemServices) {
            await refreshUpdatesList();
            refreshApps();
          }
        },
        successNotify: { summary: _("Installed %s", name), body: _("%s is ready to use", name) },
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
            ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
            signal,
          );
        }
        return installFlatpakFile(piloti, filePath, {
          signal,
          onUpdate: ({ line, progress, stream, row }) => pushLine(line, progress, stream, row),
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
  }, [piloti, refreshApps, refreshInstalled, refreshUpdatesList, selectItem, startOperation, systemServices]);
  const handledPayloadRef = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (!initialPayload || handledPayloadRef.current === initialPayload) return;
    handledPayloadRef.current = initialPayload;
    handlePayload(initialPayload);
  }, [initialPayload, handlePayload]);

  // Menu commands integration (`piloti:app-action` + `publishWindowMenuState`).
  React.useEffect(() => {
    if (!windowId) return;
    publishWindowMenuState(windowId, {
      "applications:sort-popularity": { checked: sortMode === "popularity" },
      "applications:sort-name": { checked: sortMode === "name" },
      "applications:sort-newest": { checked: sortMode === "newest" },
      "applications:sort-updated": { checked: sortMode === "updated" },
      "applications:toggle-progress": { checked: progressExpanded },
      "applications:refresh": { disabled: isBusy },
    });
  }, [isBusy, progressExpanded, sortMode, windowId]);

  React.useEffect(() => {
    const onAction = (e: Event) => {
      const detail = (e as CustomEvent<{ windowId?: string; actionId?: string }>).detail;
      if (!detail?.actionId) return;
      if (detail.windowId && detail.windowId !== windowId) return;
      if (detail.actionId.startsWith("piloti:open-path:")) {
        handlePayload(detail.actionId.slice("piloti:open-path:".length));
        return;
      }
      switch (detail.actionId) {
        case "applications:sort-popularity":
          setSortMode("popularity");
          break;
        case "applications:sort-name":
          setSortMode("name");
          break;
        case "applications:sort-newest":
          setSortMode("newest");
          break;
        case "applications:sort-updated":
          setSortMode("updated");
          break;
        case "applications:toggle-progress":
          setProgressExpanded((prev) => !prev);
          break;
        case "applications:refresh":
          handleRefreshCatalog();
          break;
      }
    };
    window.addEventListener("piloti:app-action", onAction);
    return () => window.removeEventListener("piloti:app-action", onAction);
  }, [handlePayload, handleRefreshCatalog, selectItem, windowId]);

  const showCategory = React.useCallback((id: ApplicationsCategory) => {
    setMimeFilter(null);
    setCategory(id);
  }, []);

  const {
    highlightedId,
    onSidebarKeyDown,
    onSidebarKeyUp,
    onContentKeyDown,
  } = useSidebarKeyboardNav({
    itemIds: NAV_ITEM_IDS,
    activeId: category,
    onActivate: showCategory,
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
    const totalUpdates = flatpakUpdates.length + aptUpdates.length;
    return allEntries.map((entry, idx) => {
      let badge: number | undefined;
      if (entry.id === "all") {
        badge = queryCounts.all;
      } else if (entry.id === "installed") {
        badge = queryCounts.installed;
      } else if (entry.id === "updates") {
        badge = totalUpdates > 0 ? totalUpdates : undefined;
      } else if (entry.id !== "discover" && (highlightedId === entry.id || query.trim())) {
        badge = queryCounts.byCategory.get(entry.id) ?? 0;
      }
      return {
        id: entry.id,
        label: _(entry.label),
        icon: entry.icon,
        selected: highlightedId === entry.id,
        onClick: () => showCategory(entry.id),
        badge,
        separatorAfter: idx === firstSep || idx === secondSep,
      };
    });
  }, [aptUpdates.length, flatpakUpdates.length, highlightedId, query, queryCounts, showCategory]);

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
      title={_("App Market")}
      sidebarItems={sidebarItems}
      sidebarWidthClass="w-44"
      sidebarId="applications-sidebar"
      compactBreakpoint={580}
      sidebarRef={sidebarRef}
      onSidebarKeyDown={onSidebarKeyDown}
      onSidebarKeyUp={onSidebarKeyUp}
      onKeyDown={(e) => {
        // A dialog's keys bubble up to here: they are not a search.
        if (confirmUninstall || confirmInstall) return;
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "f") {
          e.preventDefault();
          setSearchOpen(true);
          requestAnimationFrame(() => searchInputRef.current?.focus());
          return;
        }
        if (
          category !== "updates" &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          e.key.length === 1 &&
          e.key !== " " &&
          !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target instanceof HTMLElement && e.target.isContentEditable))
        ) {
          e.preventDefault();
          setSearchOpen(true);
          setQuery((prev) => prev + e.key);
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
              {catalogState && (
                <HeaderNote>
                  {catalogState === "downloading"
                    ? _("Downloading the full catalog…")
                    : _("Full catalog unavailable, showing popular apps")}
                </HeaderNote>
              )}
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
                  [
                    selectedItem.version ? _("Version %s", selectedItem.version) : null,
                    selectedUpdate?.version
                      ? _("Update available: %s", selectedUpdate.version)
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || undefined
                }
              >
                {activeOp?.status === "running" && activeItem?.appId === selectedItem.appId ? (
                  <Button type="button" variant="secondary" disabled>
                    {activityLabel(activeOp.kind)}
                  </Button>
                ) : !selectedItem.installed ? (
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
        <>
          <ProgressFooter
            operation={activeOp}
            expanded={progressExpanded}
            onToggleExpanded={() => setProgressExpanded((prev) => !prev)}
            onCancel={handleCancelOperation}
          />
          {confirmUninstall && (
            <ConfirmDialog
              destructive
              title={_("Uninstall %s?", confirmUninstall.item.title)}
              description={_(
                "This application will be removed from your computer.",
              )}
              confirmLabel={_("Uninstall")}
              onConfirm={() => {
                const { item, deleteData } = confirmUninstall;
                setConfirmUninstall(null);
                setDeleteDataChoice(deleteData);
                const saved =
                  readVfsStateJson<Record<string, unknown>>(VFS_STATE_PATHS.appStoreMeta) ?? {};
                writeVfsStateJson(VFS_STATE_PATHS.appStoreMeta, {
                  ...saved,
                  deleteDataOnUninstall: deleteData,
                });
                performUninstall(item, deleteData);
              }}
              onCancel={() => setConfirmUninstall(null)}
            >
              <label className="piloti-apps-dialog-check">
                <Checkbox
                  checked={confirmUninstall.deleteData}
                  onCheckedChange={(checked) =>
                    setConfirmUninstall((prev) =>
                      prev ? { ...prev, deleteData: Boolean(checked) } : prev,
                    )
                  }
                />
                <span>{_("Remove application data")}</span>
              </label>
            </ConfirmDialog>
          )}
          {confirmInstall && (
            <ConfirmDialog
              title={_("Install %s?", confirmInstall.item.title)}
              description={_(
                "This application requires additional platform runtimes to be downloaded.",
              )}
              confirmLabel={_("Install")}
              onConfirm={() => {
                const { item } = confirmInstall;
                setConfirmInstall(null);
                performInstall(item);
              }}
              onCancel={() => setConfirmInstall(null)}
            >
              <div className="piloti-apps-runtime-list">
                {confirmInstall.preview.items.map((req) => (
                  <div key={req.ref} className="piloti-apps-runtime-row">
                    <span className="piloti-apps-runtime-ref">
                      {req.ref}
                      {req.branch ? ` (${req.branch})` : ""}
                    </span>
                    {req.downloadSize && (
                      <span className="piloti-apps-runtime-size">
                        {req.downloadSize}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </ConfirmDialog>
          )}
        </>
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
                      ? _("Applications are up to date")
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
                    {_("Check")}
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
                    const isExpanded = Boolean(expandedFlatpakUpdates[upd.appId]);
                    return (
                      <div key={upd.appId}>
                        <div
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
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={isExpanded ? _("Collapse") : _("Expand")}
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedFlatpakUpdates((prev) => ({
                                  ...prev,
                                  [upd.appId]: !prev[upd.appId],
                                }));
                              }}
                              className="piloti-apps-icon-btn shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronDownIcon className="size-4" />
                              ) : (
                                <ChevronRightIcon className="size-4" />
                              )}
                            </button>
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
                        {isExpanded && (
                          <div className="piloti-apps-update-details">
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              <span>
                                {_("ID")}: {upd.appId}
                              </span>
                              {upd.branch && (
                                <span>
                                  {_("Branch")}: {upd.branch}
                                </span>
                              )}
                              {match?.version && upd.version && (
                                <span>
                                  {match.version} → {upd.version}
                                </span>
                              )}
                              {match?.origin && (
                                <span>
                                  {_("Remote")}: {match.origin}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="piloti-apps-updates-banner">
                <div className="flex min-w-0 items-center gap-2">
                  {aptUpdates.length > 0 && (
                    <button
                      type="button"
                      aria-expanded={aptExpanded}
                      aria-label={aptExpanded ? _("Collapse") : _("Expand")}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAptExpanded((prev) => !prev);
                      }}
                      className="piloti-apps-icon-btn shrink-0"
                    >
                      {aptExpanded ? (
                        <ChevronDownIcon className="size-4" />
                      ) : (
                        <ChevronRightIcon className="size-4" />
                      )}
                    </button>
                  )}
                  <div className="min-w-0">
                    <div className="piloti-apps-row-title">
                      {aptUpdates.length === 0
                        ? _("System is up to date")
                        : _("%d system updates available", aptUpdates.length)}
                    </div>
                    <p className="piloti-apps-row-subtitle">
                      {_("System Updates (APT)")}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isBusy}
                    onClick={handleCheckAptUpdates}
                  >
                    <RefreshCwIcon className="mr-1.5 size-3.5" />
                    {_("Check")}
                  </Button>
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
              </div>

              {aptUpdates.length > 0 && aptExpanded && (
                <div className="piloti-apps-list">
                  {aptUpdates.map((pkg) => (
                    <div key={pkg.name} className="piloti-apps-row">
                      <div className="min-w-0">
                        <div className="piloti-apps-row-title">{pkg.name}</div>
                        <p className="piloti-apps-row-subtitle">
                          {pkg.currentVersion
                            ? `${pkg.currentVersion} → ${pkg.newVersion}`
                            : pkg.newVersion}
                          {pkg.architecture ? ` · ${pkg.architecture}` : ""}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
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
              {!mimeFilter && category === "discover" && !query.trim() ? (
                <>
                  <FeaturedBanner items={featuredItems} onSelect={selectItem} />

                  <section className="piloti-apps-section">
                    <div className="piloti-apps-section-header">
                      <h2 className="piloti-apps-section-title">{_("Categories")}</h2>
                    </div>
                    <div className="piloti-apps-category-grid">
                      {GENRE_SIDEBAR_KEYS.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCategory(cat.id);
                          }}
                          className="piloti-apps-category-card"
                        >
                          {cat.icon}
                          <span className="truncate">{_(cat.label)}</span>
                        </button>
                      ))}
                    </div>
                  </section>

                  {(
                    [
                      {
                        key: "popular",
                        title: _("Popular"),
                        items: discoverSections.popular,
                        sort: "popularity" as SortMode,
                      },
                      {
                        key: "updated",
                        title: _("New Versions"),
                        items: discoverSections.updated,
                        sort: "updated" as SortMode,
                      },
                      {
                        key: "newest",
                        title: _("New Apps"),
                        items: discoverSections.newest,
                        sort: "newest" as SortMode,
                      },
                    ] as const
                  ).map(
                    (sec) =>
                      sec.items.length > 0 && (
                        <section key={sec.key} className="piloti-apps-section">
                          <div className="piloti-apps-section-header">
                            <h2 className="piloti-apps-section-title">{sec.title}</h2>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSortMode(sec.sort);
                                setCategory("all");
                              }}
                            >
                              {_("Show more")}
                            </Button>
                          </div>
                          <div className="piloti-apps-card-grid">
                            {sec.items.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                data-selected={selectedId === item.id ? "true" : undefined}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  selectItem(item.id);
                                }}
                                className="piloti-apps-card"
                              >
                                <FlatpakAppIcon
                                  url={item.iconUrl}
                                  title={item.title}
                                  className="size-12"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="piloti-apps-row-title">{item.title}</div>
                                  <p className="piloti-apps-row-subtitle">{item.subtitle}</p>
                                </div>
                              </button>
                            ))}
                          </div>
                        </section>
                      ),
                  )}
                </>
              ) : filteredItems.length === 0 ? (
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
                          activity={runningItem?.appId === item.appId ? activeOp?.kind : undefined}
                          hasUpdate={updateByAppId.has(item.appId)}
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
              {category === "installed" && !mimeFilter && (
                <RuntimesSection query={query} installed={installedEntries} />
              )}
            </>
          )}
        </main>
      )}
    </AppSplitView>
  );
}

