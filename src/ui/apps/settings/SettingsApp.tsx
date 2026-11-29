import { useWindowTitle } from "@/ui/hooks/use-window-title";
import * as React from "react";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { usePiloti } from "@/platform/shared/piloti";
import {
  BellIcon,
  DockIcon as LucideDockIcon,
  GlobeIcon,
  PuzzleIcon,
  ImageIcon,
  KeyboardIcon,
  MonitorIcon,
  PaletteIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  TypeIcon,
} from "lucide-react";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { HeaderBar, HeaderHeading } from "@/ui/components/elements/header-bar";
import { AppSplitView, type SidebarItem } from "@/ui/components/elements/split-view";
import { Button } from "@/ui/components/ui/button";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";
import {
  useSettings,
  useSystemBackends,
  useWindowActions,
} from "@/ui/context/DesktopStateContext";
import type { GnomeSettingsPanel } from "@/platform/native/index";
import { _ } from "@/core/util/i18n";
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

type SettingsPaneId =
  | "appearance"
  | "fonts"
  | "dock"
  | "topbar"
  | "displays"
  | "notifications"
  | "keyboard"
  | "security"
  | "wallpaper"
  | "system"
  | "extensions";

const PANES: {
  id: SettingsPaneId;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
}[] = [
  {
    id: "appearance",
    label: "Appearance",
    subtitle: "Theme, accent color, desktop",
    icon: <SymbolicIcon name="preferences-desktop-appearance" fallback={PaletteIcon} />,
  },
  {
    id: "fonts",
    label: "Fonts",
    subtitle: "Typeface, size, style & rendering",
    icon: <SymbolicIcon name="preferences-desktop-font" fallback={TypeIcon} />,
  },
  {
    id: "dock",
    label: "Dock",
    subtitle: "Size, position, zoom",
    icon: <LucideDockIcon />,
  },
  {
    id: "topbar",
    label: "Control Panel",
    subtitle: "Clock, date, seconds, battery",
    icon: <SymbolicIcon name="preferences-system" fallback={SlidersHorizontalIcon} />,
  },
  {
    id: "displays",
    label: "Displays",
    subtitle: "Monitors, virtual cast & workspaces",
    icon: <SymbolicIcon name="video-display" fallback={MonitorIcon} />,
  },
  {
    id: "keyboard",
    label: "Keyboard",
    subtitle: "Language & shortcut keys",
    icon: <SymbolicIcon name="input-keyboard" fallback={KeyboardIcon} />,
  },
  {
    id: "notifications",
    label: "Notifications",
    subtitle: "Banners, previews & history",
    icon: <SymbolicIcon name="preferences-system-notifications" fallback={BellIcon} />,
  },
  {
    id: "security",
    label: "Permissions",
    subtitle: "Flatpak permissions, notifications & search",
    icon: <SymbolicIcon name="security-high" fallback={ShieldCheckIcon} />,
  },
  {
    id: "wallpaper",
    label: "Wallpaper",
    subtitle: "Dynamic meshes & custom backgrounds",
    icon: <SymbolicIcon name="image-x-generic" fallback={ImageIcon} />,
  },
  {
    id: "system",
    label: "System",
    subtitle: "Language",
    icon: <GlobeIcon />,
  },
  {
    id: "extensions",
    label: "Extensions",
    subtitle: "Web extensions & desktop plugins",
    icon: <SymbolicIcon name="application-x-addon" fallback={PuzzleIcon} />,
  },
];

const PANE_TO_GNOME: Partial<Record<SettingsPaneId, GnomeSettingsPanel>> = {
  appearance: "appearance",
  wallpaper: "background",
};

// Each pane is a chunk of its own: only the one shown is loaded.
const ExtensionsPane = React.lazy(() => import("./ExtensionsPane").then((m) => ({ default: m.ExtensionsPane })));
const SystemPane = React.lazy(() => import("./SystemPane").then((m) => ({ default: m.SystemPane })));
const AppearancePane = React.lazy(() => import("./AppearancePane").then((m) => ({ default: m.AppearancePane })));
const DisplaysPane = React.lazy(() => import("./DisplaysPane").then((m) => ({ default: m.DisplaysPane })));
const DockPane = React.lazy(() => import("./DockPane").then((m) => ({ default: m.DockPane })));
const FontsPane = React.lazy(() => import("./FontsPane").then((m) => ({ default: m.FontsPane })));
const KeyboardPane = React.lazy(() => import("./KeyboardPane").then((m) => ({ default: m.KeyboardPane })));
const NotificationsPane = React.lazy(() => import("./NotificationsPane").then((m) => ({ default: m.NotificationsPane })));
const SecurityPane = React.lazy(() => import("./SecurityPane").then((m) => ({ default: m.SecurityPane })));
const TopBarPane = React.lazy(() => import("./TopBarPane").then((m) => ({ default: m.TopBarPane })));
const WallpaperPane = React.lazy(() => import("./WallpaperPane").then((m) => ({ default: m.WallpaperPane })));

const SETTINGS_ACTIVE_PANE_KEY = "piloti.settings.activePane.v1";

function isSettingsPaneId(
  value: string | null | undefined
): value is SettingsPaneId {
  return Boolean(value && PANES.some((p) => p.id === value));
}

export function SettingsApp({
  initialPane,
}: {
  initialPane?: string;
}) {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const { gnomeCapabilities } = useSystemBackends();
  const { openGnomeSettings } = useWindowActions();

  const [activePane, setActivePane] = React.useState<SettingsPaneId>(() => {
    if (isSettingsPaneId(initialPane)) {
      return initialPane;
    }
    const iniPane = getCachedPilotiAppIni("settings").General?.lastPane;
    if (isSettingsPaneId(iniPane)) return iniPane;
    try {
      const saved = readVfsStateString(
        VFS_STATE_PATHS.settingsPane,
        SETTINGS_ACTIVE_PANE_KEY
      )?.trim();
      if (isSettingsPaneId(saved)) return saved;
    } catch {
      // ignore storage errors
    }
    return "appearance";
  });

  React.useEffect(() => {
    if (isSettingsPaneId(initialPane)) {
      setActivePane(initialPane);
      return;
    }
    let cancelled = false;
    readPilotiAppIni(piloti, "settings").then((ini) => {
      if (cancelled) return;
      const pane = ini.General?.lastPane;
      if (isSettingsPaneId(pane)) {
        setActivePane(pane);
      }
    });
    const unsubIni = subscribeVfsPath(
      getPilotiAppIniVfsPath("settings"),
      (raw) => {
        if (!raw) return;
        const pane = parseIniText(raw).General?.lastPane;
        if (isSettingsPaneId(pane)) {
          setActivePane(pane);
        }
      }
    );
    const unsubPane = subscribeVfsPath(VFS_STATE_PATHS.settingsPane, (raw) => {
      const pane = parseVfsStateString(raw);
      if (isSettingsPaneId(pane)) {
        setActivePane(pane);
      }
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

  const matchingGnomePanel = PANE_TO_GNOME[activePane];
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
    itemIds: PANES.map((p) => p.id),
    activeId: activePane,
    onActivate: (id) => setActivePane(id),
    sidebarRef: sidebarNavRef,
    contentRef: detailContentRef,
  });

  const sidebarItems: SidebarItem[] = PANES.map((pane) => ({
    id: pane.id,
    label: _(pane.label),
    icon: pane.icon,
    selected: highlightedPane === pane.id,
    onClick: () => setActivePane(pane.id),
  }));

  return (
    <AppSplitView
      title={_("Settings")}
      iconName="settings"
      sidebarItems={sidebarItems}
      sidebarWidthClass="w-[176px]"
      sidebarId="settings-sidebar"
      sidebarDensity="tall"
      sidebarRef={sidebarNavRef}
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
            {matchingGnomePanel &&
              systemServices &&
              gnomeCapabilities.gnomeControlCenter && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openGnomeSettings(matchingGnomePanel)}
                  className="h-6 text-ui-small"
                >
                  {_("System Settings…")}
                </Button>
              )}
          </HeaderBar.End>
        </HeaderBar>
      )}
    >
      {({ onContentScroll }) => (
        <div
          ref={detailContentRef}
          onKeyDown={onContentKeyDown}
          onScroll={onContentScroll}
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            activePane === "wallpaper" || activePane === "displays"
              ? "overflow-hidden"
              : "overflow-y-auto",
          )}
        >
          <React.Suspense fallback={null}>
          {activePane === "appearance" && <AppearancePane />}
          {activePane === "fonts" && <FontsPane />}
          {activePane === "dock" && <DockPane />}
          {activePane === "topbar" && <TopBarPane />}
          {activePane === "displays" && <DisplaysPane />}
          {activePane === "keyboard" && <KeyboardPane />}
          {activePane === "notifications" && <NotificationsPane />}
          {activePane === "security" && <SecurityPane />}
          {activePane === "wallpaper" && <WallpaperPane />}
          {activePane === "system" && <SystemPane />}
          {activePane === "extensions" && <ExtensionsPane />}
          </React.Suspense>
        </div>
      )}
    </AppSplitView>
  );
}
