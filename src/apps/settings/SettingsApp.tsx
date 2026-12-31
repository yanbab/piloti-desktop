import { AccessibilityIcon, ClockIcon, HistoryIcon } from "lucide-react";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import {
  AppWindowIcon,
  CameraIcon,
  BellIcon,
  NetworkIcon,
  PrinterIcon,
  DockIcon as LucideDockIcon,
  GlobeIcon,
  PuzzleIcon,
  Share2Icon,
  ImageIcon,
  KeyboardIcon,
  MonitorIcon,
  PaletteIcon,
  SlidersHorizontalIcon,
  UsersIcon,
  Volume2Icon,
} from "lucide-react";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { HeaderBar, HeaderHeading } from "@/ui/components/elements/header-bar";
import { AppSplitView, type SidebarItem } from "@/ui/components/elements/split-view";
import { SearchField } from "@/ui/components/ui/search-field";
import { LAUNCHER_SETTINGS_PANES } from "@/core/system/launcher-sources";
import { scoreMatch, searchTokens } from "@/core/launcher/search";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";
import { _, getLocale, subscribeLocale } from "@/core/util/i18n";
import {
  getCachedPilotiAppIni,
  getPilotiAppIniVfsPath,
  parseIniText,
  readPilotiAppIni,
  writePilotiAppIni,
} from "@/core/config/piloti-ini";
import {
  parseVfsStateString,
  readVfsStateString,
  subscribeVfsPath,
  VFS_STATE_PATHS,
  writeVfsStateString,
} from "@/core/state/vfs-state";
import { cn } from "@/core/util/utils";
import { DeviceStrip, DeviceStripView } from "@/shell/desktop/DeviceStrip";

type SettingsPaneId =
  | "appearance"
  | "dock"
  | "topbar"
  | "datetime"
  | "protection"
  | "displays"
  | "sound"
  | "webcam"
  | "notifications"
  | "keyboard"
  | "wallpaper"
  | "sharing"
  | "system"
  | "network"
  | "printers"
  | "accessibility"
  | "users"
  | "default-apps"
  | "extensions";

const PANES: {
  id: SettingsPaneId;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
  section: 0 | 1 | 2;
}[] = [
  // Sections: 0 Personalization, 1 Hardware, 2 System; sorted by title when shown.
  {
    id: "appearance",
    section: 0,
    label: "Appearance",
    subtitle: "Theme, accent color, desktop",
    icon: <SymbolicIcon name="preferences-desktop-appearance" fallback={PaletteIcon} />,
  },
  {
    id: "dock",
    section: 0,
    label: "Desktop & Dock",
    subtitle: "Size, position, zoom",
    icon: <LucideDockIcon />,
  },
  {
    id: "topbar",
    section: 0,
    label: "Menubar",
    subtitle: "Date, battery, launcher",
    icon: <SymbolicIcon name="preferences-system" fallback={SlidersHorizontalIcon} />,
  },
  {
    id: "wallpaper",
    section: 0,
    label: "Wallpaper",
    subtitle: "Dynamic meshes & custom backgrounds",
    icon: <SymbolicIcon name="image-x-generic" fallback={ImageIcon} />,
  },
  {
    id: "displays",
    section: 1,
    label: "Displays",
    subtitle: "Monitors, virtual cast & workspaces",
    icon: <SymbolicIcon name="video-display" fallback={MonitorIcon} />,
  },
  {
    id: "keyboard",
    section: 1,
    label: "Keyboard",
    subtitle: "Language & shortcut keys",
    icon: <SymbolicIcon name="input-keyboard" fallback={KeyboardIcon} />,
  },
  {
    id: "sound",
    section: 1,
    label: "Sound",
    subtitle: "Output, volume & system sounds",
    icon: <SymbolicIcon name="audio-volume-high" fallback={Volume2Icon} />,
  },
  {
    id: "webcam",
    section: 1,
    label: "Webcam",
    subtitle: "Camera & preview",
    icon: <SymbolicIcon name="camera-photo" fallback={CameraIcon} />,
  },
  {
    id: "default-apps",
    section: 2,
    label: "Applications",
    subtitle: "Web, mail, files & media",
    icon: <SymbolicIcon name="application-x-executable" fallback={AppWindowIcon} />,
  },
  {
    id: "datetime",
    section: 2,
    label: "Date & Time",
    subtitle: "Time zone, automatic time",
    icon: <ClockIcon />,
  },
  {
    id: "protection",
    section: 2,
    label: "System Protection",
    subtitle: "Restore points & previous versions",
    icon: <HistoryIcon />,
  },
  {
    id: "extensions",
    section: 2,
    label: "Plugins",
    subtitle: "Desktop plugins & themes",
    icon: <SymbolicIcon name="application-x-addon" fallback={PuzzleIcon} />,
  },
  {
    id: "network",
    section: 2,
    label: "Network",
    subtitle: "Wired & VPN",
    icon: <NetworkIcon />,
  },
  {
    id: "accessibility",
    section: 2,
    label: "Accessibility",
    subtitle: "Text size",
    icon: <AccessibilityIcon />,
  },
  {
    id: "printers",
    section: 1,
    label: "Printers",
    subtitle: "Add & manage",
    icon: <PrinterIcon />,
  },
  {
    id: "notifications",
    section: 0,
    label: "Notifications",
    subtitle: "Banners, previews & history",
    icon: <SymbolicIcon name="preferences-system-notifications" fallback={BellIcon} />,
  },
  {
    id: "sharing",
    section: 2,
    label: "Sharing",
    subtitle: "Files, web, remote login & hostname",
    icon: <Share2Icon />,
  },
  {
    id: "system",
    section: 2,
    label: "System",
    subtitle: "Language",
    icon: <GlobeIcon />,
  },
  {
    id: "users",
    section: 2,
    label: "Users",
    subtitle: "Accounts, passwords & pictures",
    icon: <UsersIcon />,
  },
];

// Each pane is a chunk of its own: only the one shown is loaded.
const FontsPane = React.lazy(() => import("./FontsPane").then((m) => ({ default: m.FontsPane })));
const ExtensionsPane = React.lazy(() => import("./ExtensionsPane").then((m) => ({ default: m.ExtensionsPane })));
const WebcamPane = React.lazy(() => import("./WebcamPane").then((m) => ({ default: m.WebcamPane })));
const SoundPane = React.lazy(() => import("./SoundPane").then((m) => ({ default: m.SoundPane })));
const ProtectionPane = React.lazy(() => import("./ProtectionPane").then((m) => ({ default: m.ProtectionPane })));
const DateTimePane = React.lazy(() => import("./DateTimePane").then((m) => ({ default: m.DateTimePane })));
const DefaultAppsPane = React.lazy(() => import("./DefaultAppsPane").then((m) => ({ default: m.DefaultAppsPane })));
const PrintersPane = React.lazy(() => import("./PrintersPane").then((m) => ({ default: m.PrintersPane })));
const AccessibilityPane = React.lazy(() => import("./AccessibilityPane").then((m) => ({ default: m.AccessibilityPane })));
const NetworkPane = React.lazy(() => import("./NetworkPane").then((m) => ({ default: m.NetworkPane })));
const UsersPane = React.lazy(() => import("./UsersPane").then((m) => ({ default: m.UsersPane })));
const SystemPane = React.lazy(() => import("./SystemPane").then((m) => ({ default: m.SystemPane })));
const AppearancePane = React.lazy(() => import("./AppearancePane").then((m) => ({ default: m.AppearancePane })));
const DisplaysPane = React.lazy(() => import("./DisplaysPane").then((m) => ({ default: m.DisplaysPane })));
const DockPane = React.lazy(() => import("./DockPane").then((m) => ({ default: m.DockPane })));
const KeyboardPane = React.lazy(() => import("./KeyboardPane").then((m) => ({ default: m.KeyboardPane })));
const NotificationsPane = React.lazy(() => import("./NotificationsPane").then((m) => ({ default: m.NotificationsPane })));
const SharingPane = React.lazy(() => import("./SharingPane").then((m) => ({ default: m.SharingPane })));
const TopBarPane = React.lazy(() => import("./TopBarPane").then((m) => ({ default: m.TopBarPane })));
const WallpaperPane = React.lazy(() => import("./WallpaperPane").then((m) => ({ default: m.WallpaperPane })));

/** Panes that moved: Fonts is a part of Appearance. */
/** What else a pane is found by, shared with the Launcher. */
const paneKeywords = (id: string): string => LAUNCHER_SETTINGS_PANES.find((p) => p.id === id)?.keywords ?? "";

const PANE_ALIASES: Readonly<Record<string, SettingsPaneId>> = { fonts: "appearance" };

function isSettingsPaneId(
  value: string | null | undefined
): value is SettingsPaneId {
  return Boolean(value && PANES.some((p) => p.id === value));
}

/** The pane a name stands for, `fonts` included. */
function resolvePane(value: string | null | undefined): SettingsPaneId | null {
  if (isSettingsPaneId(value)) return value;
  return (value && PANE_ALIASES[value]) || null;
}

export function SettingsApp({
  initialPane,
}: {
  initialPane?: string;
}) {
  const piloti = usePiloti();

  const [activePane, setActivePane] = React.useState<SettingsPaneId>(() => {
    const first = resolvePane(initialPane);
    if (first) return first;
    const iniPane = resolvePane(getCachedPilotiAppIni("settings").General?.lastPane);
    if (iniPane) return iniPane;
    try {
      const saved = readVfsStateString(
        VFS_STATE_PATHS.settingsPane,
      )?.trim();
      const savedPane = resolvePane(saved);
      if (savedPane) return savedPane;
    } catch {
      // ignore storage errors
    }
    return "appearance";
  });

  React.useEffect(() => {
    const requested = resolvePane(initialPane);
    if (requested) {
      setActivePane(requested);
      return;
    }
    let cancelled = false;
    readPilotiAppIni(piloti, "settings").then((ini) => {
      if (cancelled) return;
      const pane = resolvePane(ini.General?.lastPane);
      if (pane) setActivePane(pane);
    });
    const unsubIni = subscribeVfsPath(
      getPilotiAppIniVfsPath("settings"),
      (raw) => {
        if (!raw) return;
        const pane = resolvePane(parseIniText(raw).General?.lastPane);
        if (pane) setActivePane(pane);
      }
    );
    const unsubPane = subscribeVfsPath(VFS_STATE_PATHS.settingsPane, (raw) => {
      const pane = resolvePane(parseVfsStateString(raw));
      if (pane) setActivePane(pane);
    });
    return () => {
      cancelled = true;
      unsubIni();
      unsubPane();
    };
  }, [piloti, initialPane]);

  React.useEffect(() => {
    try {
      writeVfsStateString(VFS_STATE_PATHS.settingsPane, activePane);
    } catch {
      // ignore storage errors
    }
    void writePilotiAppIni(piloti, "settings", "General", {
      lastPane: activePane,
    });
  }, [activePane, piloti]);

  const locale = React.useSyncExternalStore(subscribeLocale, getLocale);
  const [query, setQuery] = React.useState("");
  const searchRef = React.useRef<HTMLInputElement | null>(null);
  const sortedPanes = React.useMemo(() => {
    const tokens = searchTokens(query);
    if (tokens.length === 0) {
      return [...PANES].sort((a, b) => a.section - b.section || _(a.label).localeCompare(_(b.label), locale));
    }
    // The Launcher's algorithm, best match first.
    return PANES.map((pane) => ({
      pane,
      score: scoreMatch(tokens, _(pane.label), `${pane.label} ${_(pane.subtitle)} ${paneKeywords(pane.id)} ${_(paneKeywords(pane.id))}`),
    }))
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score || _(a.pane.label).localeCompare(_(b.pane.label), locale))
      .map((entry) => entry.pane);
  }, [locale, query]);
  const searching = query.trim() !== "";
  // A search shows the best match at once, unless the pane open is one of them.
  React.useEffect(() => {
    const best = sortedPanes[0];
    if (searching && best && !sortedPanes.some((p) => p.id === activePane)) setActivePane(best.id);
  }, [searching, sortedPanes, activePane]);
  const currentPaneMeta = PANES.find((p) => p.id === activePane);
  useWindowTitle(currentPaneMeta ? _(currentPaneMeta.label) : null);
  const sidebarNavRef = React.useRef<HTMLElement | null>(null);
  const detailContentRef = React.useRef<HTMLDivElement | null>(null);
  const {
    highlightedId: highlightedPane,
    onSidebarKeyDown,
    onSidebarKeyUp,
    onContentKeyDown,
  } = useSidebarKeyboardNav({
    itemIds: sortedPanes.map((p) => p.id),
    activeId: activePane,
    onActivate: (id) => setActivePane(id),
    sidebarRef: sidebarNavRef,
    contentRef: detailContentRef,
  });

  const sidebarItems: SidebarItem[] = sortedPanes.map((pane, i) => ({
    id: pane.id,
    label: _(pane.label),
    icon: pane.icon,
    selected: highlightedPane === pane.id,
    separatorAfter: !searching && (sortedPanes[i + 1]?.section ?? pane.section) !== pane.section,
    onClick: () => setActivePane(pane.id),
  }));

  return (
    <AppSplitView
      title={_("Settings")}
      iconName="settings"
      sidebarItems={sidebarItems}
      sidebarWidthClass="w-44"
      sidebarId="settings-sidebar"
      sidebarDensity="tall"
      sidebarRef={sidebarNavRef}
      sidebarTop={
        <SearchField
          ref={searchRef}
          variant="filled"
          size="lg"
          className="w-full"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && sortedPanes[0]) {
              e.preventDefault();
              setActivePane(sortedPanes[0].id);
              detailContentRef.current?.querySelector<HTMLElement>("button, input, [tabindex]")?.focus();
            }
          }}
          placeholder={_("Search")}
          aria-label={_("Search")}
        />
      }
      onSidebarKeyDown={onSidebarKeyDown}
      onSidebarKeyUp={onSidebarKeyUp}
      contentClassName="bg-ui-window"
      header={({ contentScrolled }) => (
        <HeaderBar
          className={cn(
            "transition-colors",
            contentScrolled ? "border-ui-separator" : "border-transparent",
          )}
        >
          <HeaderBar.Start>
            <HeaderHeading>{currentPaneMeta ? _(currentPaneMeta.label) : ""}</HeaderHeading>
          </HeaderBar.Start>
          <HeaderBar.End className="min-w-0 shrink">
            {/* Panes add their controls here with HeaderBar.Portal. */}
            <HeaderBar.Outlet />
          </HeaderBar.End>
        </HeaderBar>
      )}
    >
      {({ onContentScroll }) => {
        const withDevice = activePane === "wallpaper" || activePane === "displays" || activePane === "system";
        const pane = (
          <React.Suspense fallback={null}>
            {activePane === "appearance" && (
              <>
                <AppearancePane />
                <FontsPane />
              </>
            )}
            {activePane === "dock" && <DockPane />}
            {activePane === "topbar" && <TopBarPane />}
            {activePane === "datetime" && <DateTimePane />}
            {activePane === "protection" && <ProtectionPane />}
            {activePane === "displays" && <DisplaysPane />}
            {activePane === "keyboard" && <KeyboardPane />}
            {activePane === "sound" && <SoundPane />}
            {activePane === "webcam" && <WebcamPane />}
            {activePane === "notifications" && <NotificationsPane />}
            {activePane === "wallpaper" && <WallpaperPane />}
            {activePane === "sharing" && <SharingPane />}
            {activePane === "system" && <SystemPane />}
            {activePane === "default-apps" && <DefaultAppsPane />}
            {activePane === "network" && <NetworkPane />}
            {activePane === "accessibility" && <AccessibilityPane />}
            {activePane === "printers" && <PrintersPane />}
            {activePane === "users" && <UsersPane />}
            {activePane === "extensions" && <ExtensionsPane />}
          </React.Suspense>
        );
        return (
          <div
            ref={detailContentRef}
            onKeyDown={onContentKeyDown}
            onScroll={onContentScroll}
            className={cn(
              "flex min-h-0 flex-1 flex-col",
              withDevice ? "overflow-hidden" : "overflow-y-auto",
            )}
          >
            {/* One laptop for Wallpapers, Displays and System: it stays put when the pane changes. */}
            <DeviceStrip>
              {({ spec }) => (
                <>
                  {withDevice && <DeviceStripView spec={spec} />}
                  {activePane === "system" ? (
                    <div className="min-h-0 flex-1 overflow-y-auto">{pane}</div>
                  ) : (
                    pane
                  )}
                </>
              )}
            </DeviceStrip>
          </div>
        );
      }}
    </AppSplitView>
  );
}
