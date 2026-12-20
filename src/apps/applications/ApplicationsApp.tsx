/**
 * App Market: Flathub's catalog, the system's packages and their updates. It
 * talks to its sources through `PackageSource` only (`core/ports/package-source.ts`);
 * the host says how to launch, notify and show icons.
 */
import * as React from "react";
import {
  ArrowUpCircleIcon,
  FlaskConicalIcon,
  Gamepad2Icon,
  MusicIcon,
  PackageIcon,
  PaletteIcon,
  RefreshCwIcon,
  WrenchIcon,
} from "@/ui/components/ui/symbols";
import {
  BoxesIcon,
  BriefcaseIcon,
  CheckCircle2Icon,
  Code2Icon,
  LayersIcon,
  LayoutGridIcon,
  Loader2Icon,
  SparklesIcon,
} from "lucide-react";
import { activityLabel } from "@/apps/applications/activity";
import {
  catalogItem,
  CATEGORY_LABELS,
  packageKey,
  parsePackageLink,
  type ApplicationsCategory,
  type CatalogItem,
  type SortMode,
} from "@/apps/applications/data";
import { FeaturedBanner, PackageIconBox } from "@/apps/applications/FeaturedBanner";
import type { ApplicationsHost, ApplicationsNotification } from "@/apps/applications/host";
import { PackageInfo } from "@/apps/applications/PackageInfo";
import {
  canOpen,
  installedTarget,
  PackageCard,
  PackageGrid,
  PackageMenu,
  type PackageActions,
} from "@/apps/applications/PackageCard";
import { PlanDialog, type PlanRequest } from "@/apps/applications/PlanDialog";
import { ProgressFooter } from "@/apps/applications/ProgressFooter";
import { RuntimesSection } from "@/apps/applications/RuntimesSection";
import { SourcePage, type KindFilter } from "@/apps/applications/SourcePage";
import { UpdatesPage } from "@/apps/applications/UpdatesPage";
import { useSources, type SourceState } from "@/apps/applications/use-sources";
import { COLLECTION_APPS } from "@/core/data/app-store-collections";
import { flatpakEntry } from "@/core/packages/flatpak";
import { appIdKey, matches, rankEntries } from "@/core/packages/match";
import { createOperations, operationOn, type Operation } from "@/core/packages/operations";
import type { PackageAction, PackageEntry, PackageResult, PackageSource } from "@/core/ports/package-source";
import { readVfsStateJson, VFS_STATE_PATHS, writeVfsStateJson } from "@/core/state/vfs-state";
import { _ } from "@/core/util/i18n";
import { setXdgAppUrgent } from "@/core/xdg/xdg-badge-count";
import { publishWindowMenuState } from "@/platform/shared/app-bridge";
import { packageSources } from "@/platform/shared/package-sources";
import { usePiloti } from "@/platform/shared/piloti";
import { runPowerAction } from "@/platform/shared/system-commands";
import { HeaderBar, HeaderHeading, HeaderNote } from "@/ui/components/elements/header-bar";
import { AppSplitView, type SidebarItem } from "@/ui/components/elements/split-view";
import { Button } from "@/ui/components/ui/button";
import { EmptyState } from "@/ui/components/ui/empty-state";
import { InfoPane, useInfoPane } from "@/ui/components/ui/info-pane";
import { SearchField } from "@/ui/components/ui/search-field";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";
import { onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";

export interface ApplicationsAppProps {
  windowId?: string;
  initialPayload?: string;
}

interface SidebarKey {
  id: ApplicationsCategory;
  label: string;
  icon: React.ReactNode;
}

const PRIMARY_SIDEBAR_KEYS: SidebarKey[] = [
  { id: "discover", label: "Discover", icon: <SparklesIcon className="size-4" /> },
  { id: "all", label: "All", icon: <LayoutGridIcon className="size-4" /> },
  { id: "installed", label: "Installed", icon: <CheckCircle2Icon className="size-4" /> },
  { id: "updates", label: "Updates", icon: <ArrowUpCircleIcon className="size-4" /> },
];

const COLLECTION_SIDEBAR_KEYS: SidebarKey[] = [
  { id: "gnome-apps", label: "GNOME", icon: <LayersIcon className="size-4" /> },
  { id: "kde-apps", label: "KDE", icon: <Code2Icon className="size-4" /> },
];

const GENRE_SIDEBAR_KEYS: SidebarKey[] = [
  { id: "Games", label: "Games", icon: <Gamepad2Icon className="size-4" /> },
  { id: "Graphics", label: "Graphics", icon: <PaletteIcon className="size-4" /> },
  { id: "Development", label: "Development", icon: <Code2Icon className="size-4" /> },
  { id: "Productivity", label: "Productivity", icon: <BriefcaseIcon className="size-4" /> },
  { id: "Multimedia", label: "Multimedia", icon: <MusicIcon className="size-4" /> },
  { id: "Science", label: "Science", icon: <FlaskConicalIcon className="size-4" /> },
  { id: "Utilities", label: "Utilities", icon: <WrenchIcon className="size-4" /> },
];

const GNOME_IDS = new Set(
  COLLECTION_APPS.filter((app) => app.collection === "core-apps" || app.collection === "circle-apps").map(
    (app) => app.appId,
  ),
);
const KDE_IDS = new Set(COLLECTION_APPS.filter((app) => app.collection === "kde-apps").map((app) => app.appId));

/** Known before any catalog is read. */
const COLLECTION_ENTRIES: PackageEntry[] = COLLECTION_APPS.map((app) =>
  flatpakEntry({
    appId: app.appId,
    name: app.name,
    description: app.description,
    iconUrl: app.iconUrl,
    mainCategories: app.mainCategories,
    origin: "flathub",
    installed: false,
  }),
);

/** Whether the list keeps the order of the search: the sort menu is for browsing. */
const sortItems = (items: readonly CatalogItem[], mode: SortMode): CatalogItem[] => {
  const by: Record<SortMode, (entry: PackageEntry) => number> = {
    popularity: (entry) => entry.installsLastMonth ?? 0,
    newest: (entry) => entry.addedAt ?? 0,
    updated: (entry) => entry.updatedAt ?? 0,
    name: () => 0,
  };
  const value = by[mode];
  // Without figures (the catalog not downloaded yet), the list keeps its own order:
  // the popular apps it was given are already in order, alphabetical would not be.
  return [...items].sort((a, b) => {
    const [x, y] = [value(a.entry), value(b.entry)];
    if (x !== y) return y - x;
    return mode !== "name" && x === 0 ? 0 : a.entry.name.localeCompare(b.entry.name);
  });
};

interface StoreMeta {
  deleteDataOnUninstall?: boolean;
}

function notificationFor(
  { source, action, title, entry }: Operation,
  result: PackageResult,
  installed: readonly PackageEntry[],
): Omit<ApplicationsNotification, "appName"> | null {
  const name = title ?? "";
  if (result.canceled) return null;
  if (!result.ok) {
    const summary =
      action.kind === "install" || action.kind === "install-file"
        ? _("Failed to install %s", name)
        : action.kind === "remove"
          ? _("Failed to uninstall %s", name)
          : action.kind === "refresh"
            ? _("Check failed")
            : action.kind === "repair"
              ? _("Repair failed")
              : _("Update failed");
    return { summary, body: result.error || _("Command failed"), urgency: "critical" };
  }
  switch (action.kind) {
    case "install": {
      const now = installed.find((e) => e.id === action.entry.id) ?? entry;
      return {
        summary: _("Installed %s", now?.name ?? name),
        body: action.entry.id,
        ...(now?.launchId ? { launch: now.launchId } : {}),
      };
    }
    case "install-file":
      return { summary: _("Installed %s", name), body: action.path };
    case "remove":
      return { summary: _("Uninstalled %s", name), body: action.entry.id };
    case "update":
      return { summary: _("Updated %s", name), body: source.name };
    case "update-all":
      return action.offline
        ? { summary: _("Updates ready"), body: _("They will be installed when the computer restarts.") }
        : { summary: _("Updates installed"), body: _(source.title) };
    case "cancel-offline":
      return null;
    case "repair":
      return { summary: _("Repair finished"), body: _(source.title) };
    case "refresh":
      return null;
  }
}

export function ApplicationsApp({
  host,
  windowId,
  initialPayload,
}: ApplicationsAppProps & { host: ApplicationsHost }) {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const { refreshApps, getAppIconUrl } = host.useApps();
  const { launchApp, notify, setBadgeCount, setProgress } = host.useActions();

  const sources = React.useMemo(() => packageSources(piloti), [piloti]);
  const { states, refresh } = useSources(sources);
  const statesRef = React.useRef(states);
  statesRef.current = states;
  const sourceOf = React.useCallback((id: string) => sources.find((s) => s.id === id), [sources]);
  const stateOf = (id: string) => states.find((s) => s.source.id === id);
  const catalogStates = states.filter((s) => s.source.catalog);
  const listedStates = states.filter((s) => !s.source.catalog && s.availability?.available);

  const [category, setCategory] = React.useState<ApplicationsCategory>("discover");
  const [typed, setQuery] = React.useState("");
  /** Behind what is typed when the lists are long: the field never waits for them. */
  const query = React.useDeferredValue(typed);
  const [sortMode, setSortMode] = React.useState<SortMode>("popularity");
  const [kind, setKind] = React.useState<KindFilter>("app");
  const [selected, setSelected] = React.useState<PackageEntry | null>(null);
  const [mimeFilter, setMimeFilter] = React.useState<{
    mimeType: string;
    loading: boolean;
    entries: PackageEntry[];
  } | null>(null);

  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const sidebarRef = React.useRef<HTMLElement | null>(null);
  const mainRef = React.useRef<HTMLElement | null>(null);

  const showCategory = React.useCallback((id: ApplicationsCategory) => {
    setMimeFilter(null);
    setCategory(id);
  }, []);

  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [category, query, kind]);

  // The catalog: what this computer has of it, then the whole of it.
  const [catalogVersion, setCatalogVersion] = React.useState(0);
  /** While the full catalog is not there: the list is the short one. */
  const [catalogState, setCatalogState] = React.useState<"downloading" | "failed" | null>(null);
  React.useEffect(() => {
    const controller = new AbortController();
    for (const { catalog } of sources) {
      if (!catalog) continue;
      void (async () => {
        await catalog.load();
        if (controller.signal.aborted) return;
        setCatalogVersion((v) => v + 1);
        setCatalogState(catalog.complete() ? null : "downloading");
        const synced = await catalog.sync({ signal: controller.signal }).catch(() => ({ updated: false }));
        if (controller.signal.aborted) return;
        if (synced.updated) setCatalogVersion((v) => v + 1);
        setCatalogState(catalog.complete() ? null : "failed");
      })();
    }
    return () => controller.abort();
  }, [sources]);

  // What is being done. Its lists are read again when it ends, whoever asked.
  const settleRef = React.useRef<(operation: Operation, result: PackageResult) => Promise<void>>(async () => {});
  const [operations] = React.useState(() => createOperations((op, result) => settleRef.current(op, result)));
  const running = React.useSyncExternalStore(operations.subscribe, operations.get);
  const { current, queue } = running;
  const [logOpen, setLogOpen] = React.useState(false);

  settleRef.current = async (operation, result) => {
    const { source, action } = operation;
    if (action.kind === "refresh") setCatalogVersion((v) => v + 1);
    // Canceled or failed too: some of it may have been done.
    const installed = await refresh(source).catch(() => []);
    for (const { source: other, availability } of statesRef.current) {
      if (other !== source && !availability?.available) void refresh(other).catch(() => undefined);
    }
    refreshApps();
    const note = notificationFor(operation, result, installed);
    if (note) notify({ appName: "App Market", ...note });
    if (!result.ok && !result.canceled) setLogOpen(true);
  };

  const updateCount = states.reduce((sum, s) => sum + s.updates.length, 0);
  React.useEffect(() => setBadgeCount(updateCount), [updateCount, setBadgeCount]);

  const isRunning = current?.status === "running";
  const progress = isRunning ? current.progress : undefined;
  React.useEffect(() => {
    setProgress(typeof progress === "number" ? progress / 100 : progress);
    return () => setProgress(undefined);
  }, [progress, setProgress]);

  // Asking for something: what it changes is worked out first, and shown when it matters.
  const [request, setRequest] = React.useState<PlanRequest | null>(null);
  const [planning, setPlanning] = React.useState<string | null>(null);
  const ask = React.useCallback(
    async (source: PackageSource, action: PackageAction, title: string, entry?: PackageEntry) => {
      setXdgAppUrgent("applications", false);
      // The log opens by itself on an error: it closes with it.
      if (operations.get().current?.status === "error") setLogOpen(false);
      const start = () => operations.start({ source, action, title, entry });
      if (action.kind === "refresh" || action.kind === "repair") return start();
      const always = action.kind === "remove";
      const pending: PlanRequest = { source, action, title, plan: null };
      const key = entry ? packageKey(source.id, entry.id) : null;
      if (always) setRequest(pending);
      else setPlanning(key);
      const plan = await source.plan(action).catch((error: unknown) => ({
        changes: [],
        confirm: true,
        essential: [],
        desktop: [],
        error: String(error),
      }));
      if (!always) setPlanning((now) => (now === key ? null : now));
      if (!always && !plan.confirm) return start();
      setRequest((now) =>
        // A removal's dialog may have been closed, or another opened, meanwhile.
        always && now !== pending ? now : { ...pending, plan },
      );
    },
    [operations],
  );

  const infoPane = useInfoPane("applications-info");
  const { setOpen: setInfoOpen } = infoPane;
  // Its actions are the app's: it is open from the start, when the window has room for it.
  React.useEffect(() => {
    if ((mainRef.current?.clientWidth ?? 0) >= 900) setInfoOpen(true);
  }, [setInfoOpen]);
  const select = React.useCallback(
    (entry: PackageEntry) => {
      setSelected(entry);
      setInfoOpen(true);
    },
    [setInfoOpen],
  );

  const [menu, setMenu] = React.useState<{ entry: PackageEntry; at: { x: number; y: number } } | null>(null);
  const actions = React.useMemo<PackageActions>(() => {
    const about =
      (make: (entry: PackageEntry) => PackageAction) =>
      (entry: PackageEntry) => {
        const source = sourceOf(entry.source);
        if (!source) return;
        // Installing a Flathub app's Debian package keeps the app selected.
        setSelected((now) => (now && now.source !== entry.source && now.name === entry.name ? now : entry));
        void ask(source, make(entry), entry.name, entry);
      };
    return {
      select,
      install: about((entry) => ({ kind: "install", entry })),
      remove: about((entry) => ({ kind: "remove", entry })),
      update: about((entry) => ({ kind: "update", id: entry.id })),
      open: (entry) => {
        if (systemServices) return launchApp(entry.launchId ?? entry.id);
        notify({ appName: "App Market", summary: entry.name, body: _("Runs natively on Linux") });
      },
      menu: (entry, at) => setMenu({ entry, at }),
    };
  }, [ask, launchApp, notify, select, sourceOf, systemServices]);

  const activityOf = (entry: PackageEntry): string | undefined => {
    if (planning === packageKey(entry.source, entry.id)) return _("Preparing…");
    const operation = operationOn(running, entry.source, entry.id);
    return operation && activityLabel(operation);
  };
  const updateOf = (entry: PackageEntry) =>
    entry.installed ? stateOf(entry.source)?.updates.find((u) => u.id === entry.id) : undefined;
  const iconOf = (entry: PackageEntry) => entry.iconUrl ?? getAppIconUrl(entry.icon) ?? getAppIconUrl(entry.launchId);

  // The same app in other sources: Debian's package of a Flathub app, by AppStream id.
  const [appIdMaps, setAppIdMaps] = React.useState<ReadonlyMap<string, ReadonlyMap<string, string>>>(new Map());
  const appIdSources = states
    .filter((s) => s.source.appIds && s.availability?.available)
    .map((s) => s.source);
  const appIdSourcesKey = appIdSources.map((s) => s.id).join(",");
  React.useEffect(() => {
    let live = true;
    for (const source of appIdSources) {
      source
        .appIds?.()
        .then((ids) => live && setAppIdMaps((prev) => new Map(prev).set(source.id, ids)))
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the sources, by id
  }, [appIdSourcesKey, catalogVersion]);
  const alternativesOf = React.useMemo(() => {
    const cache = new Map<string, readonly PackageEntry[]>();
    const none: readonly PackageEntry[] = [];
    return (entry: PackageEntry): readonly PackageEntry[] => {
      if (!sourceOf(entry.source)?.catalog || appIdMaps.size === 0) return none;
      const key = packageKey(entry.source, entry.id);
      let found = cache.get(key);
      if (!found) {
        const list: PackageEntry[] = [];
        for (const [sourceId, ids] of appIdMaps) {
          const id = sourceId !== entry.source && ids.get(appIdKey(entry.id));
          if (!id) continue;
          const here = states
            .find((s) => s.source.id === sourceId)
            ?.installed.find((e) => e.id === id || e.id.startsWith(`${id}:`));
          list.push(
            here ?? {
              source: sourceId,
              id,
              name: entry.name,
              summary: entry.summary,
              icon: entry.icon,
              iconUrl: entry.iconUrl,
              installed: false,
              kind: "app",
            },
          );
        }
        found = list.length ? list : none;
        cache.set(key, found);
      }
      return found;
    };
  }, [appIdMaps, sourceOf, states]);
  const sourceName = React.useCallback((entry: PackageEntry) => sourceOf(entry.source)?.name ?? entry.source, [sourceOf]);

  // Every app of the sources with a catalog, and what is installed of them.
  const catalogInstalled = catalogStates.map((s) => s.installed);
  const catalogItems = React.useMemo<CatalogItem[]>(() => {
    void catalogVersion;
    const byKey = new Map<string, PackageEntry>();
    const add = (entry: PackageEntry) => {
      const key = packageKey(entry.source, entry.id);
      const prev = byKey.get(key);
      const known = Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined));
      byKey.set(key, prev ? { ...prev, ...known, iconUrl: prev.iconUrl ?? entry.iconUrl } as PackageEntry : entry);
    };
    COLLECTION_ENTRIES.forEach(add);
    for (const { catalog } of sources) catalog?.entries().forEach(add);
    catalogInstalled.flat().forEach(add);
    return [...byKey.values()].map(catalogItem);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the lists, not the array around them
  }, [catalogVersion, sources, ...catalogInstalled]);

  // Until the whole catalog is here, what Flathub finds is added to what is known.
  const [found, setFound] = React.useState<CatalogItem[]>([]);
  React.useEffect(() => {
    const wanted = query.trim();
    const incomplete = sources.filter((s) => s.catalog && !s.catalog.complete());
    if (!wanted || incomplete.length === 0) return setFound([]);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      for (const source of incomplete) {
        source.search(wanted, controller.signal).then(
          (entries) => !controller.signal.aborted && setFound(entries.map(catalogItem)),
          () => undefined,
        );
      }
    }, 240);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [catalogVersion, query, sources]);

  // Matched once, for both the list and the sidebar's counts.
  const matchingItems = React.useMemo(() => {
    const known = new Set(catalogItems.map((item) => item.key));
    const all = [...catalogItems, ...found.filter((item) => !known.has(item.key))];
    return query.trim() ? all.filter((item) => matches(item.entry, query) || !known.has(item.key)) : all;
  }, [catalogItems, found, query]);

  const runningEntry = isRunning ? current.entry : undefined;
  const shownItems = React.useMemo(() => {
    if (mimeFilter) {
      const known = new Map(catalogItems.map((item) => [item.key, item]));
      return mimeFilter.entries.map((entry) => known.get(packageKey(entry.source, entry.id)) ?? catalogItem(entry));
    }
    const inCategory = ({ entry, category: own }: CatalogItem) => {
      if (category === "installed") return entry.installed;
      if (category === "gnome-apps") return GNOME_IDS.has(entry.id);
      if (category === "kde-apps") return KDE_IDS.has(entry.id);
      return category === "discover" || category === "all" || own === category;
    };
    const shown = matchingItems.filter(inCategory);
    const isCatalogEntry = runningEntry && sourceOf(runningEntry.source)?.catalog;
    if (category === "installed" && isCatalogEntry && !query.trim()) {
      // Followed from here while it installs.
      const key = packageKey(runningEntry.source, runningEntry.id);
      if (!shown.some((item) => item.key === key)) shown.unshift(catalogItem(runningEntry));
    }
    if (query.trim()) {
      const byEntry = new Map(shown.map((item) => [item.entry, item]));
      return rankEntries(sortItems(shown, sortMode).map((item) => item.entry), query).map((entry) => byEntry.get(entry)!);
    }
    return sortItems(shown, sortMode);
  }, [catalogItems, category, matchingItems, mimeFilter, query, runningEntry, sortMode, sourceOf]);
  const shownEntries = React.useMemo(() => shownItems.map((item) => item.entry), [shownItems]);

  const counts = React.useMemo(() => {
    const byCategory = new Map<string, number>([["all", matchingItems.length]]);
    const add = (id: string) => byCategory.set(id, (byCategory.get(id) ?? 0) + 1);
    byCategory.set("installed", 0);
    for (const { entry, category: own } of matchingItems) {
      if (entry.installed) add("installed");
      add(own);
      if (GNOME_IDS.has(entry.id)) add("gnome-apps");
      if (KDE_IDS.has(entry.id)) add("kde-apps");
    }
    return byCategory;
  }, [matchingItems]);

  const discover = React.useMemo(() => {
    const top = (mode: SortMode) => sortItems(catalogItems, mode).slice(0, 6);
    const dated = (key: "updatedAt" | "addedAt") => catalogItems.some(({ entry }) => entry[key]);
    return {
      featured: catalogItems.slice(0, 8),
      sections: [
        { key: "newest", title: "New Apps", sort: "newest" as SortMode, items: dated("addedAt") ? top("newest") : [] },
        { key: "updated", title: "New Versions", sort: "updated" as SortMode, items: dated("updatedAt") ? top("updated") : [] },
      ],
    };
  }, [catalogItems]);

  // The selected package as it is now: installed since, or found by a search since cleared.
  const selectedKey = selected && packageKey(selected.source, selected.id);
  const selectedState = selected ? stateOf(selected.source) : undefined;
  const selectedItem = selectedKey ? catalogItems.find((item) => item.key === selectedKey) : undefined;
  const selectedEntry: PackageEntry | null =
    selected &&
    (selectedState?.installed.find((e) => e.id === selected.id && !selectedState.source.catalog) ??
      selectedItem?.entry ?? {
        ...selected,
        installed: selectedState?.installed.some((e) => e.id === selected.id) ?? selected.installed,
      });

  const check = (source: PackageSource) => void ask(source, { kind: "refresh" }, _(source.title));
  const repair = (source: PackageSource) => void ask(source, { kind: "repair" }, _(source.title));

  // `uninstall://<id>` (Folders' Applications, right click): shows where it is
  // listed and asks, once it is.
  const [pendingUninstall, setPendingUninstall] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!pendingUninstall) return;
    for (const { source, installed } of states) {
      const entry = installed.find((e) => e.id === pendingUninstall || e.launchId === pendingUninstall);
      if (!entry) continue;
      showCategory(source.catalog ? "installed" : `source:${source.id}`);
      setQuery("");
      select(entry);
      actions.remove(entry);
      setPendingUninstall(null);
      return;
    }
    // The installed lists may still be loading.
    const timer = window.setTimeout(() => setPendingUninstall(null), 15000);
    return () => window.clearTimeout(timer);
  }, [actions, pendingUninstall, select, showCategory, states]);

  // What a link asks for (`appstream://…`, `apt://…`, `install:flatpak:<path>`),
  // at start or while the window is open.
  const handlePayload = React.useCallback(
    (payload: string) => {
      const link = parsePackageLink(payload);
      if (!link) return;
      const named = (source: PackageSource, id: string): PackageEntry => ({
        source: source.id,
        id,
        name: id,
        installed: false,
        kind: "other",
      });
      switch (link.kind) {
        case "uninstall":
          setPendingUninstall(link.appId);
          return;
        case "app": {
          const source = sources.find((s) => s.can.links?.includes("appstream"));
          if (!source) return;
          showCategory("all");
          setQuery(link.appId);
          select(named(source, link.appId));
          return;
        }
        case "mime": {
          const { mimeType } = link;
          setCategory("all");
          setQuery("");
          setMimeFilter({ mimeType, loading: true, entries: [] });
          void Promise.all(sources.map((s) => s.findByMimeType?.(mimeType).catch(() => []) ?? [])).then((lists) => {
            const entries = lists.flat();
            // Another page may have been chosen since.
            setMimeFilter((now) => (now?.mimeType === mimeType ? { mimeType, loading: false, entries } : now));
            if (entries[0]) select(entries[0]);
          });
          return;
        }
        case "apt": {
          const source = sources.find((s) => s.can.links?.includes("apt"));
          if (!source) return;
          const entry = named(source, link.packageName);
          showCategory(`source:${source.id}`);
          setKind("all");
          setQuery(entry.id);
          actions.install(entry);
          return;
        }
        case "file":
        case "deb": {
          const ext = link.path.split(".").pop()?.toLowerCase() ?? "";
          const source = sources.find((s) => s.can.installFile?.includes(ext));
          if (source) void ask(source, { kind: "install-file", path: link.path }, link.path.split("/").pop() || link.path);
        }
      }
    },
    [actions, ask, select, showCategory, sources],
  );
  const handledPayloadRef = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (!initialPayload || handledPayloadRef.current === initialPayload) return;
    handledPayloadRef.current = initialPayload;
    handlePayload(initialPayload);
  }, [initialPayload, handlePayload]);

  // Menu commands integration (`piloti:app-action` + `publishWindowMenuState`).
  const refreshing = [current, ...queue].some(
    (op) => op?.action.kind === "refresh" && (op.status === "running" || op.status === "queued"),
  );
  React.useEffect(() => {
    if (!windowId) return;
    publishWindowMenuState(windowId, {
      "applications:sort-popularity": { checked: sortMode === "popularity" },
      "applications:sort-name": { checked: sortMode === "name" },
      "applications:sort-newest": { checked: sortMode === "newest" },
      "applications:sort-updated": { checked: sortMode === "updated" },
      "applications:toggle-progress": { checked: logOpen },
      "applications:refresh": { disabled: refreshing },
    });
  }, [logOpen, refreshing, sortMode, windowId]);

  React.useEffect(() => {
    const onAction = (detail: ShellEventMap["piloti:app-action"]) => {
      if (!detail?.actionId) return;
      if (detail.windowId && detail.windowId !== windowId) return;
      if (detail.actionId.startsWith("piloti:open-path:")) {
        handlePayload(detail.actionId.slice("piloti:open-path:".length));
        return;
      }
      const sort = /^applications:sort-(popularity|name|newest|updated)$/.exec(detail.actionId);
      if (sort) setSortMode(sort[1] as SortMode);
      else if (detail.actionId === "applications:toggle-progress") setLogOpen((prev) => !prev);
      else if (detail.actionId === "applications:refresh") {
        for (const { source, availability } of statesRef.current) {
          if (source.catalog && availability?.available) void ask(source, { kind: "refresh" }, _(source.title));
        }
      }
    };
    return onShellEvent("piloti:app-action", onAction);
  }, [ask, handlePayload, windowId]);

  const sidebarKeys: (SidebarKey & { separatorAfter?: boolean })[] = [
    ...PRIMARY_SIDEBAR_KEYS.map((key, i, all) => ({ ...key, separatorAfter: i === all.length - 1 })),
    ...listedStates.map(({ source }, i, all) => ({
      id: `source:${source.id}` as const,
      label: source.title,
      icon: <BoxesIcon className="size-4" />,
      separatorAfter: i === all.length - 1,
    })),
    ...COLLECTION_SIDEBAR_KEYS.map((key, i, all) => ({ ...key, separatorAfter: i === all.length - 1 })),
    ...GENRE_SIDEBAR_KEYS,
  ];
  const { highlightedId, onSidebarKeyDown, onSidebarKeyUp, onContentKeyDown } = useSidebarKeyboardNav({
    itemIds: sidebarKeys.map((item) => item.id),
    activeId: category,
    onActivate: showCategory,
    sidebarRef,
    contentRef: mainRef,
  });
  const pageState = listedStates.find(({ source }) => category === `source:${source.id}`);
  const browsing = !pageState && category !== "updates";
  const badgeOf = (id: ApplicationsCategory): number | undefined => {
    if (id === "updates") return updateCount || undefined;
    // What the search finds counts only where it is searched: not on a source's page.
    const searching = Boolean(query.trim());
    if (id === "all" || id === "installed") return searching && !browsing ? undefined : counts.get(id);
    // A source's own page counts for itself.
    if (id === "discover" || id.startsWith("source:")) return undefined;
    return (highlightedId === id || searching) && browsing ? (counts.get(id) ?? 0) : undefined;
  };
  const sidebarItems: SidebarItem[] = sidebarKeys.map(({ id, label, icon, separatorAfter }) => ({
    id,
    label: _(label),
    icon,
    selected: highlightedId === id,
    onClick: () => showCategory(id),
    badge: badgeOf(id),
    separatorAfter,
  }));

  const listProps = {
    scrollRef: mainRef,
    selectedKey,
    activityOf,
    iconOf,
    actions,
    hasUpdate: (e: PackageEntry) => Boolean(updateOf(e)),
    alternativesOf,
    sourceName,
  };
  const checkedAt = states.reduce<number | undefined>(
    (latest, s) => (s.checkedAt && (!latest || s.checkedAt > latest) ? s.checkedAt : latest),
    undefined,
  );
  const checkAll = () => {
    for (const { source, availability } of statesRef.current) if (availability?.available) check(source);
  };
  const featuredAction = (entry: PackageEntry) => {
    const alternatives = alternativesOf(entry);
    const target = installedTarget(entry, alternatives);
    const activity = activityOf(entry) ?? alternatives.map(activityOf).find(Boolean);
    if (activity) return <Button type="button" disabled>{activity}</Button>;
    if (target.installed && updateOf(target)) {
      return <Button type="button" onClick={() => actions.update(target)}>{_("Update")}</Button>;
    }
    if (canOpen(target)) return <Button type="button" onClick={() => actions.open(target)}>{_("Open")}</Button>;
    if (!target.installed) return <Button type="button" onClick={() => actions.install(entry)}>{_("Install")}</Button>;
    return null;
  };
  const selectedAlternatives = selectedEntry ? alternativesOf(selectedEntry) : [];
  const shownOperation = current && (logOpen || current.status === "running" || current.status === "error") ? current : null;

  /** The search covers the lists: Updates has none to search, All is shown instead. */
  const search = (text: string) => {
    if (text.trim() && category === "updates") showCategory("all");
    setQuery(text);
  };
  const openSearch = () => requestAnimationFrame(() => searchInputRef.current?.focus());
  const onKeyDown = (e: React.KeyboardEvent) => {
    // A dialog's keys bubble up to here: they are not a search.
    if (request || e.altKey) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      openSearch();
      return;
    }
    const typing =
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      (e.target instanceof HTMLElement && e.target.isContentEditable);
    if (e.ctrlKey || e.metaKey || e.key.length !== 1 || e.key === " " || typing) return;
    e.preventDefault();
    search(typed + e.key);
    openSearch();
  };

  return (
    <AppSplitView
      title={_("App Market")}
      sidebarItems={sidebarItems}
      sidebarWidthClass="w-44"
      sidebarId="applications-sidebar"
      compactBreakpoint={580}
      sidebarRef={sidebarRef}
      sidebarTop={
        <SearchField
          ref={searchInputRef}
          variant="filled"
          size="lg"
          className="piloti-apps-search w-full"
          value={typed}
          onChange={(e) => search(e.target.value)}
          placeholder={_("Search")}
          aria-label={_("Search")}
        />
      }
      onSidebarKeyDown={onSidebarKeyDown}
      onSidebarKeyUp={onSidebarKeyUp}
      onKeyDown={onKeyDown}
      header={
        <HeaderBar>
          <HeaderBar.Start>
            <div className="flex items-center gap-2 px-2">
              <HeaderHeading>{_(pageState?.source.title ?? CATEGORY_LABELS[category] ?? "")}</HeaderHeading>
              {browsing && catalogState && (
                <HeaderNote>
                  {catalogState === "downloading"
                    ? _("Downloading the full catalog…")
                    : _("Full catalog unavailable, showing popular apps")}
                </HeaderNote>
              )}
              {(isRunning || planning) && (
                <Loader2Icon className="size-4 animate-spin opacity-70" aria-label={_("Loading…")} />
              )}
            </div>
          </HeaderBar.Start>
        </HeaderBar>
      }
      rightPane={
        <InfoPane pane={infoPane}>
          {selectedEntry && selectedState ? (
            <PackageInfo
              key={selectedKey}
              source={selectedState.source}
              entry={selectedEntry}
              iconUrl={iconOf(selectedEntry)}
              category={selectedItem?.category}
              update={updateOf(installedTarget(selectedEntry, selectedAlternatives))}
              activity={activityOf(selectedEntry) ?? selectedAlternatives.map(activityOf).find(Boolean)}
              alternatives={selectedAlternatives}
              sourceName={sourceName}
              actions={actions}
              openUrl={(url) => launchApp("browser", { payload: url })}
            />
          ) : (
            <div className="ui-empty-state">
              <div className="ui-empty-state-title">{_("No selection")}</div>
              {browsing && <p className="ui-empty-state-description">{_("%d items", shownItems.length)}</p>}
            </div>
          )}
        </InfoPane>
      }
      footer={
        <>
          <ProgressFooter
            operation={shownOperation}
            waiting={queue.length}
            expanded={logOpen}
            onToggleExpanded={() => setLogOpen((prev) => !prev)}
            onCancel={() => current && operations.cancel(current.id)}
            onDismiss={() => {
              operations.dismiss();
              setLogOpen(false);
            }}
          />
          {menu && (
            <PackageMenu
              entry={menu.entry}
              at={menu.at}
              activity={activityOf(menu.entry) ?? alternativesOf(menu.entry).map(activityOf).find(Boolean)}
              hasUpdate={Boolean(updateOf(installedTarget(menu.entry, alternativesOf(menu.entry))))}
              actions={actions}
              alternatives={alternativesOf(menu.entry)}
              sourceName={sourceName}
              onClose={() => setMenu(null)}
            />
          )}
          {request && (
            <PlanDialog
              request={request}
              deleteData={Boolean(readVfsStateJson<StoreMeta>(VFS_STATE_PATHS.appStoreMeta)?.deleteDataOnUninstall)}
              onCancel={() => setRequest(null)}
              onConfirm={(deleteData) => {
                const { source, title } = request;
                let { action } = request;
                setRequest(null);
                if (action.kind === "remove") {
                  action = { ...action, deleteData };
                  writeVfsStateJson(VFS_STATE_PATHS.appStoreMeta, {
                    ...readVfsStateJson<StoreMeta>(VFS_STATE_PATHS.appStoreMeta),
                    deleteDataOnUninstall: deleteData,
                  });
                }
                operations.start({
                  source,
                  action,
                  title,
                  entry: "entry" in action ? action.entry : undefined,
                });
              }}
            />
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
          onClick={() => setSelected(null)}
          className="piloti-apps-main overflow-y-auto outline-none"
        >
          {category === "updates" ? (
            <UpdatesPage
              states={states}
              selectedKey={selectedKey}
              activityOf={activityOf}
              iconOf={iconOf}
              entryOf={({ source, installed }, update) =>
                catalogItems.find((item) => item.key === packageKey(source.id, update.id))?.entry ??
                installed.find((e) => e.id === update.id || e.id.startsWith(`${update.id}:`)) ?? {
                  source: source.id,
                  id: update.id,
                  name: update.name,
                  installed: true,
                  kind: "other",
                }
              }
              busy={({ source }) =>
                [...(isRunning ? [current] : []), ...queue].some(
                  (op) =>
                    op.source === source &&
                    (op.action.kind === "update-all" || op.action.kind === "refresh" || op.action.kind === "cancel-offline"),
                )
              }
              actions={actions}
              onCheck={({ source }) => check(source)}
              onUpdateAll={({ source }, offline) => void ask(source, { kind: "update-all", offline }, _(source.title))}
              onCancelOffline={({ source }) => void ask(source, { kind: "cancel-offline" }, _(source.title))}
              onRestart={() => void runPowerAction(piloti, "restart")}
              onRepair={({ source }) => repair(source)}
            />
          ) : pageState ? (
            <SourcePage
              key={pageState.source.id}
              state={pageState}
              query={query}
              kind={kind}
              onKindChange={setKind}
              onRepair={() => repair(pageState.source)}
              {...listProps}
            />
          ) : (
            <>
              {catalogStates.map((state) => (
                <MissingNotice
                  key={state.source.id}
                  state={state}
                  installer={listedStates.find(({ source }) => source.id === state.availability?.install?.source)}
                  activityOf={activityOf}
                  onInstall={actions.install}
                />
              ))}
              {mimeFilter && (
                <div className="piloti-apps-updates-banner">
                  <span>
                    {mimeFilter.loading
                      ? _("Finding apps for %s…", mimeFilter.mimeType)
                      : _("Apps supporting %s", mimeFilter.mimeType)}
                  </span>
                  <Button type="button" variant="secondary" onClick={() => setMimeFilter(null)}>
                    {_("Show All")}
                  </Button>
                </div>
              )}
              {!mimeFilter && category === "discover" && !query.trim() ? (
                <>
                  <FeaturedBanner
                    items={discover.featured}
                    categoryLabel={(item) => _(CATEGORY_LABELS[item.category] ?? item.category)}
                    onSelect={select}
                    action={featuredAction}
                  />

                  <NewsBar
                    updates={updateCount}
                    checkedAt={checkedAt}
                    checking={refreshing}
                    onShowUpdates={() => showCategory("updates")}
                    onCheck={checkAll}
                  />

                  {discover.sections.map(
                    (section) =>
                      section.items.length > 0 && (
                        <section key={section.key} className="piloti-apps-section">
                          <div className="piloti-apps-section-header">
                            <h2 className="piloti-apps-section-title">{_(section.title)}</h2>
                            <Button
                              type="button"
                              variant="ghost"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSortMode(section.sort);
                                showCategory("all");
                              }}
                            >
                              {_("Show more")}
                            </Button>
                          </div>
                          <div className="piloti-apps-card-grid">
                            {section.items.map(({ key, entry }) => {
                              const alternatives = alternativesOf(entry);
                              const target = installedTarget(entry, alternatives);
                              return (
                                <PackageCard
                                  key={key}
                                  entry={entry}
                                  iconUrl={iconOf(entry)}
                                  selected={selectedKey === key}
                                  activity={activityOf(entry) ?? alternatives.map(activityOf).find(Boolean)}
                                  hasUpdate={Boolean(updateOf(target))}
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
                        </section>
                      ),
                  )}

                  <section className="piloti-apps-section">
                    <div className="piloti-apps-section-header">
                      <h2 className="piloti-apps-section-title">{_("Categories")}</h2>
                    </div>
                    <div className="piloti-apps-category-grid">
                      {GENRE_SIDEBAR_KEYS.map((genre) => (
                        <button
                          key={genre.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            showCategory(genre.id);
                          }}
                          className="piloti-apps-category-card"
                        >
                          {genre.icon}
                          <span className="truncate">{_(genre.label)}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                </>
              ) : shownEntries.length === 0 ? (
                <EmptyState
                  icon={<PackageIcon />}
                  title={mimeFilter?.loading ? _("Loading…") : _("No applications found")}
                />
              ) : (
                <PackageGrid entries={shownEntries} {...listProps} />
              )}
              {category === "installed" &&
                !mimeFilter &&
                catalogStates.map((state) => <RuntimesSection key={state.source.id} query={query} state={state} />)}
            </>
          )}
        </main>
      )}
    </AppSplitView>
  );
}

/** A source with a catalog to browse, but not its program: says so, and offers to install it. */
function MissingNotice({
  state: { source, availability },
  installer,
  activityOf,
  onInstall,
}: {
  state: SourceState;
  installer?: SourceState;
  activityOf: (entry: PackageEntry) => string | undefined;
  onInstall: (entry: PackageEntry) => void;
}) {
  if (!availability || availability.available) return null;
  const entry: PackageEntry | null =
    installer && availability.install
      ? { source: installer.source.id, id: availability.install.id, name: source.name, installed: false, kind: "other" }
      : null;
  const activity = entry ? activityOf(entry) : undefined;
  return (
    <div role="alert" className="piloti-apps-updates-banner">
      <div className="min-w-0">
        <div className="piloti-apps-row-title">{_("%s is not installed", source.name)}</div>
        <p className="piloti-apps-row-subtitle">{_("The applications listed here need it.")}</p>
      </div>
      {entry && (
        <Button type="button" disabled={Boolean(activity)} onClick={() => onInstall(entry)}>
          {activity ?? _("Install")}
        </Button>
      )}
    </div>
  );
}

/** Under the slide: the updates waiting, when they were last checked, and a button to check again. */
function NewsBar({
  updates,
  checkedAt,
  checking,
  onShowUpdates,
  onCheck,
}: {
  updates: number;
  checkedAt?: number;
  checking: boolean;
  onShowUpdates: () => void;
  onCheck: () => void;
}) {
  const when = checkedAt ? new Date(checkedAt) : null;
  const today = when && when.toDateString() === new Date().toDateString();
  const time = when?.toLocaleString(undefined, today ? { hour: "2-digit", minute: "2-digit" } : { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div role="region" aria-label={_("Updates")} className="piloti-apps-news" onClick={(e) => e.stopPropagation()}>
      {updates > 0 ? (
        <button type="button" data-tone="accent" onClick={onShowUpdates} className="piloti-apps-news-badge">
          <span className="piloti-apps-news-dot" />
          <span className="truncate">
            {updates === 1 ? _("1 update available") : _("%d updates available", updates)}
          </span>
        </button>
      ) : (
        <div className="piloti-apps-news-badge">
          <span className="piloti-apps-news-dot" />
          <span className="truncate">{_("All apps up to date")}</span>
        </div>
      )}
      <span className="piloti-apps-news-time">
        {time ? (
          <>
            {_("Last checked:")} <strong>{time}</strong>
          </>
        ) : (
          _("Checking for updates…")
        )}
      </span>
      <div className="piloti-apps-news-end">
        <Button type="button" variant="secondary" disabled={checking} onClick={onCheck}>
          {checking ? (
            <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
          ) : (
            <RefreshCwIcon className="mr-1.5 size-3.5" />
          )}
          {checking ? _("Checking…") : _("Check for Updates")}
        </Button>
      </div>
    </div>
  );
}
