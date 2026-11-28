import { listInstalledFontFamilies } from "@/platform/shared/system-commands";
import { InfoPane, InfoPaneToggle, useInfoPane } from "@/ui/components/ui/info-pane";
import { HeaderSearch } from "@/ui/components/ui/header-search";
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { BriefcaseIcon, CheckCircle2Icon, Code2Icon, LayersIcon, SparklesIcon } from "lucide-react";
import { ArrowUpCircleIcon, BlocksIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, FlaskConicalIcon, Gamepad2Icon, GlobeIcon, MusicIcon, PackageIcon, PaletteIcon, PuzzleIcon, RefreshCwIcon, ServerIcon, SlidersHorizontalIcon, TypeIcon, WrenchIcon, XIcon } from "@/ui/components/ui/symbols";
import { createPortal } from "react-dom";
import { HeaderBar, HeaderButton, HeaderHeading } from "@/ui/components/elements/header-bar";
import { AppSplitView, type SidebarItem } from "@/ui/components/elements/split-view";
import { AppSquircleIcon } from "@/ui/components/common/AppSymbol";
import {
  WindowControlButton,
} from "@/ui/components/ui/window";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/ui/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/ui/components/ui/dropdown-menu";
import { Switch } from "@/ui/components/ui/switch";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";
import {
  readVfsStateJson,
  VFS_STATE_PATHS,
  writeVfsStateJson,
} from "@/core/state/vfs-state";
import { Button } from "@/ui/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/ui/components/ui/context-menu";
import {
  useApps,
  useSystemBackends,
  useWindowActions,
  useDesktopSettings,
  useSettingsSelector,
  useUpdateSettings,
} from "@/ui/context/DesktopStateContext";
import { usePlugins } from "@/ui/context/PluginsContext";
import type { DiscoveredPlugin } from "@/core/plugins/types";
import {
  type AptUpdatePackage,
  ensureFlathubRemote,
  type FlatpakAppEntry,
  type FlatpakCapabilities,
  type FlatpakUpdateEntry,
  getPopularFlathubApps,
  loadPopularFlathubHits,
  installFlatpakApp,
  listAptUpdates,
  listFlatpakUpdates,
  listInstalledFlatpaks,
  probeFlatpakCapabilities,
  runAptUpdateAndFlatpakRefresh,
  runAptUpgrade,
  installDebPackage,
  installFlatpakFile,
  searchFlatpaks,
  uninstallFlatpakApp,
  updateAllFlatpaks,
  updateFlatpakApp,
} from "@/platform/shared/flatpak";
import {
  COLLECTION_APPS,
  COLLECTION_APP_IDS_BY_COLLECTION,
  type CollectionId,
} from "@/core/data/app-store-collections";
import {
  setXdgAppBadgeCount,
  setXdgAppProgress,
  setXdgAppUrgent,
} from "@/core/xdg/xdg-badge-count";
import { APP_CATALOG, type AppDefinition } from "@/core/data/catalog";
import {
  canonicalizeWebUrl,
  DEFAULT_BROWSER_WEB_APPS,
  fetchWebPageMetadata,
  getCachedWebDescription,
  getWebAppFaviconUrl,
  type InstalledWebApp,
} from "@/core/data/web-apps";
import { _ } from "@/core/util/i18n";
import { publishWindowMenuState } from "@/platform/shared/app-bridge";
import { cn } from "@/core/util/utils";
import {
  installWebAppDesktopEntry,
  removeWebAppDesktopEntry,
} from "@/platform/shared/web-apps-store";
import { useCapabilities } from "@/ui/hooks/use-capabilities";


export interface AppStoreAppProps {
  windowId?: string;
  /** `install:deb:<path>` / `install:flatpak:<path>` when a package file was opened. */
  initialPayload?: string;
}

export type StoreCategory =
  | "all"
  | "installed"
  | "updates"
  | "gnome-apps"
  | "kde-apps"
  | "web-apps"
  | "web-extensions"
  | "desktop-plugins"
  | "fonts"
  | "Games"
  | "Graphics"
  | "Development"
  | "Productivity"
  | "Multimedia"
  | "Science"
  | "Utilities";

export type AppGenreCategory =
  | "Games"
  | "Graphics"
  | "Development"
  | "Productivity"
  | "Multimedia"
  | "Science"
  | "Utilities";

export interface SoftwareSourcesState {
  webApps: boolean;
  flatpak: boolean;
  system: boolean;
  webExtensions: boolean;
  desktopPlugins: boolean;
  fonts: boolean;
}

export const DEFAULT_SOFTWARE_SOURCES: SoftwareSourcesState = {
  webApps: true,
  flatpak: true,
  system: true,
  webExtensions: true,
  desktopPlugins: true,
  fonts: true,
};

export interface ChromeExtensionEntry {
  id: string;
  name: string;
  description?: string;
  version?: string;
  enabled?: boolean;
  iconUrl?: string;
  storeUrl?: string;
  category?: AppGenreCategory;
}

export interface CuratedFontEntry {
  family: string;
  category: "Sans" | "Serif" | "Monospace" | "Display";
  subtitle: string;
  defaultInstalled?: boolean;
}

export const CURATED_WEB_EXTENSIONS: ChromeExtensionEntry[] = [
  {
    id: "cjpalhdlnbpafiamejdnhcphjbkeiagm",
    name: "uBlock Origin",
    description: "Efficient wide-spectrum content and ad blocker",
    version: "1.60.0",
    category: "Utilities",
    storeUrl: "https://chromewebstore.google.com/detail/ublock-origin/cjpalhdlnbpafiamejdnhcphjbkeiagm",
  },
  {
    id: "nngceckbapebfimnlniiiahkandclblb",
    name: "Bitwarden",
    description: "Secure and free open-source password manager",
    version: "2024.11.0",
    category: "Utilities",
    storeUrl: "https://chromewebstore.google.com/detail/bitwarden-password-manage/nngceckbapebfimnlniiiahkandclblb",
  },
  {
    id: "eimadpbcbfnmbkopoojfekhnkhdbieeh",
    name: "Dark Reader",
    description: "Dark mode for every website with custom contrast",
    version: "4.9.92",
    category: "Utilities",
    storeUrl: "https://chromewebstore.google.com/detail/dark-reader/eimadpbcbfnmbkopoojfekhnkhdbieeh",
  },
  {
    id: "fmkadmapgofadopljbjfkapdkoienihi",
    name: "React Developer Tools",
    description: "Inspect React component hierarchies in DevTools",
    version: "6.0.1",
    category: "Development",
    storeUrl: "https://chromewebstore.google.com/detail/react-developer-tools/fmkadmapgofadopljbjfkapdkoienihi",
  },
  {
    id: "dbepggeogbaibhgnhhndojpepiihcmeb",
    name: "Vimium",
    description: "The hacker's browser: keyboard-driven navigation",
    version: "2.1.2",
    category: "Productivity",
    storeUrl: "https://chromewebstore.google.com/detail/vimium/dbepggeogbaibhgnhhndojpepiihcmeb",
  },
  {
    id: "clngdbkpkpeebahjckkjfobafhncgmne",
    name: "Stylus",
    description: "Redesign the web with custom userstyles",
    version: "2.2.0",
    category: "Graphics",
    storeUrl: "https://chromewebstore.google.com/detail/stylus/clngdbkpkpeebahjckkjfobafhncgmne",
  },
  {
    id: "hlepfoohegkhhmjieoechaddaejaokhf",
    name: "Refined GitHub",
    description: "Simplifies the GitHub interface and adds useful features",
    version: "24.11.1",
    category: "Development",
    storeUrl: "https://chromewebstore.google.com/detail/refined-github/hlepfoohegkhhmjieoechaddaejaokhf",
  },
  {
    id: "mnjggcdmjocbbbhaepdhchncahnbgone",
    name: "SponsorBlock",
    description: "Skip sponsorships, intros, and outros on YouTube",
    version: "5.9.5",
    category: "Multimedia",
    storeUrl: "https://chromewebstore.google.com/detail/sponsorblock-for-youtube/mnjggcdmjocbbbhaepdhchncahnbgone",
  },
  {
    id: "aeblfdkhhhdcdjpifhhbdiojplfjncoa",
    name: "1Password",
    description: "Password manager and passkey autofill extension",
    version: "8.10.50",
    category: "Utilities",
    storeUrl: "https://chromewebstore.google.com/detail/1password-%E2%80%93-password-mana/aeblfdkhhhdcdjpifhhbdiojplfjncoa",
  },
];

export interface CuratedPluginEntry {
  id: string;
  name: string;
  description: string;
  version: string;
  kind: "plugin" | "theme";
  sourceType: "css" | "js" | "folder";
  category: AppGenreCategory;
}

export const CURATED_DESKTOP_PLUGINS: CuratedPluginEntry[] = [
  {
    id: "aurora-drift",
    name: "Aurora Drift",
    description: "Animated aurora borealis desktop wallpaper & panel glow",
    version: "1.0.0",
    kind: "theme",
    sourceType: "css",
    category: "Graphics",
  },
  {
    id: "app-indicator",
    name: "AppIndicator Tray",
    description: "Menu bar status indicators for background desktop apps",
    version: "1.0.0",
    kind: "plugin",
    sourceType: "js",
    category: "Utilities",
  },
  {
    id: "pomodoro-pill",
    name: "Pomodoro Focus Pill",
    description: "Minimalist focus timer in the top menu bar",
    version: "0.4.2",
    kind: "plugin",
    sourceType: "js",
    category: "Productivity",
  },
  {
    id: "catppuccin-mocha",
    name: "Catppuccin Mocha",
    description: "Soothing pastel dark theme for Piloti shell & GTK",
    version: "1.2.0",
    kind: "theme",
    sourceType: "css",
    category: "Graphics",
  },
  {
    id: "window-tiling-snap",
    name: "Quarter Tiling Snap",
    description: "Keyboard shortcuts for quarter-screen window snapping",
    version: "0.9.1",
    kind: "plugin",
    sourceType: "js",
    category: "Utilities",
  },
];

export const CURATED_FONTS: CuratedFontEntry[] = [
  { family: "Inter", category: "Sans", subtitle: "Clean UI sans-serif designed for computer screens", defaultInstalled: true },
  { family: "Cantarell", category: "Sans", subtitle: "GNOME & Adwaita classic humanist sans-serif", defaultInstalled: true },
  { family: "Adwaita Sans", category: "Sans", subtitle: "Modern GNOME desktop interface sans-serif", defaultInstalled: true },
  { family: "Roboto", category: "Sans", subtitle: "Neo-grotesque geometric sans-serif by Google", defaultInstalled: true },
  { family: "Noto Sans", category: "Sans", subtitle: "Universal multi-script humanist sans-serif", defaultInstalled: true },
  { family: "Ubuntu", category: "Sans", subtitle: "Humanist sans-serif with distinctive warmth", defaultInstalled: false },
  { family: "JetBrains Mono", category: "Monospace", subtitle: "Developer monospace font with code ligatures", defaultInstalled: true },
  { family: "Fira Code", category: "Monospace", subtitle: "Free monospaced font with programming ligatures", defaultInstalled: false },
  { family: "Source Code Pro", category: "Monospace", subtitle: "Monospaced coding font family by Adobe", defaultInstalled: false },
  { family: "Adwaita Mono", category: "Monospace", subtitle: "GNOME default monospace terminal font", defaultInstalled: true },
  { family: "Noto Serif", category: "Serif", subtitle: "Balanced editorial serif for long-form reading", defaultInstalled: true },
  { family: "Playfair Display", category: "Display", subtitle: "High-contrast transitional serif for headings", defaultInstalled: false },
  { family: "Merriweather", category: "Serif", subtitle: "Readable screen serif with sturdy letterforms", defaultInstalled: false },
  { family: "Space Grotesk", category: "Display", subtitle: "Proportional geometric display sans-serif", defaultInstalled: false },
];

export const WEB_SIMULATED_APT_UPDATES: AptUpdatePackage[] = [
  {
    name: "libgtk-4-1",
    currentVersion: "4.14.2+ds-1",
    newVersion: "4.14.4+ds-1",
    architecture: "amd64",
  },
  {
    name: "pipewire",
    currentVersion: "1.0.5-1",
    newVersion: "1.0.7-1",
    architecture: "amd64",
  },
  {
    name: "mesa-vulkan-drivers",
    currentVersion: "24.0.6-1",
    newVersion: "24.1.1-1",
    architecture: "amd64",
  },
];

export const WEB_SIMULATED_FLATPAK_UPDATES: FlatpakUpdateEntry[] = [
  {
    appId: "org.gnome.Calendar",
    name: "Calendar",
    version: "46.1",
    branch: "stable",
  },
  {
    appId: "org.kde.kdenlive",
    name: "Kdenlive",
    version: "24.08.2",
    branch: "stable",
  },
];

export interface DesktopPluginStoreData {
  id: string;
  name: string;
  description: string;
  version?: string;
  kind?: "plugin" | "theme";
  sourceType: "css" | "js" | "folder";
  enabled: boolean;
  installed: boolean;
  discovered?: DiscoveredPlugin;
}

export interface FontStoreData {
  family: string;
  fontCategory: "Sans" | "Serif" | "Monospace" | "Display";
  source: "System" | "Web" | "Document";
  sampleText: string;
}

export interface StoreItem {
  id: string;
  kind: "app" | "web" | "flatpak" | "extension" | "plugin" | "font";
  title: string;
  subtitle: string;
  category: AppGenreCategory;
  installed: boolean;
  removable: boolean;
  appDef?: AppDefinition;
  webApp?: InstalledWebApp;
  flatpak?: FlatpakAppEntry;
  extension?: ChromeExtensionEntry;
  plugin?: DesktopPluginStoreData;
  font?: FontStoreData;
  faviconUrl?: string;
}

export interface StoreMetaState {
  fakeInstalledAppIds: string[];
  fakeRemovedAppIds: string[];
}

export const STORE_META_STORAGE_KEY = "residence:app-store-state:v1";

export const CORE_BUILTIN_IDS = new Set([
  "nautilus",
  "settings",
  "console",
  "texts",
  "terminal",
  "app-store",
]);

export function loadStoreMeta(): StoreMetaState {
  try {
    const parsed = readVfsStateJson<Partial<StoreMetaState>>(
      VFS_STATE_PATHS.appStoreMeta,
      STORE_META_STORAGE_KEY,
    );
    if (parsed && typeof parsed === "object") {
      return {
        fakeInstalledAppIds: Array.isArray(parsed.fakeInstalledAppIds)
          ? parsed.fakeInstalledAppIds
          : [],
        fakeRemovedAppIds: Array.isArray(parsed.fakeRemovedAppIds)
          ? parsed.fakeRemovedAppIds
          : [],
      };
    }
  } catch {
    // ignore storage errors
  }
  return { fakeInstalledAppIds: [], fakeRemovedAppIds: [] };
}

export function saveStoreMeta(meta: StoreMetaState) {
  try {
    writeVfsStateJson(VFS_STATE_PATHS.appStoreMeta, meta);
  } catch {
    // ignore storage errors
  }
}

export function classifyWebAppCategory(
  app: InstalledWebApp,
): AppGenreCategory {
  const hay = `${app.title} ${app.keywords ?? ""}`.toLowerCase();
  if (
    /whiteboard|drawing|paint|photo|svg|3d|sculpt|sketch|diagram|image|vector/.test(
      hay,
    )
  ) {
    return "Graphics";
  }
  if (
    /developer|code|json|sql|css|regex|crypto|encode|docs|game engine/.test(hay)
  ) {
    return "Development";
  }
  if (/audio|music|sound|radio|midi|video|stream|webrtc/.test(hay)) {
    return "Multimedia";
  }
  if (/math|graph|geometry|calculator|weather|astronomy|globe/.test(hay)) {
    return "Science";
  }
  if (/markdown|notes|pomodoro|clock|meeting/.test(hay)) {
    return "Productivity";
  }
  return "Utilities";
}

export function normalizeStoreCategory(
  raw: string | undefined,
  app: InstalledWebApp,
): AppGenreCategory {
  if (raw === "Multimedia" || raw === "Audio & Media") return "Multimedia";
  if (raw === "Science" || raw === "Science & Math") return "Science";
  if (
    raw === "Games" ||
    raw === "Graphics" ||
    raw === "Development" ||
    raw === "Productivity" ||
    raw === "Utilities"
  ) {
    return raw;
  }
  return classifyWebAppCategory(app);
}

export function classifyCatalogCategory(
  cat: string,
): AppGenreCategory {
  if (cat === "Graphics") return "Graphics";
  if (cat === "Development") return "Development";
  if (cat === "Office" || cat === "Internet") return "Productivity";
  if (cat === "AudioVideo" || cat === "Media") return "Multimedia";
  return "Utilities";
}

export const SIDEBAR_ITEMS: Array<{
  id: StoreCategory;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: "all", label: "Explore", icon: <SparklesIcon className="size-4" /> },
  {
    id: "installed",
    label: "Installed",
    icon: <CheckCircle2Icon className="size-4" />,
  },
  {
    id: "updates",
    label: "Updates",
    icon: <ArrowUpCircleIcon className="size-4" />,
  },
];

export const COLLECTION_ITEMS: Array<{
  id: "gnome-apps" | "kde-apps" | "web-apps" | "web-extensions" | "desktop-plugins" | "fonts";
  label: string;
  icon: React.ReactNode;
}> = [
  {
    id: "gnome-apps",
    label: "GNOME",
    icon: <LayersIcon className="size-4" />,
  },
  {
    id: "kde-apps",
    label: "KDE",
    icon: <Code2Icon className="size-4" />,
  },
  {
    id: "web-apps",
    label: "Web Apps",
    icon: <GlobeIcon className="size-4" />,
  },
  {
    id: "web-extensions",
    label: "Web Extensions",
    icon: <PuzzleIcon className="size-4" />,
  },
  {
    id: "desktop-plugins",
    label: "Desktop Plugins",
    icon: <BlocksIcon className="size-4" />,
  },
  {
    id: "fonts",
    label: "Fonts",
    icon: <TypeIcon className="size-4" />,
  },
];

export function classifyFlatpakCategory(
  mainCategories?: string[],
): AppGenreCategory {
  const cats = (mainCategories ?? []).map((c) => c.toLowerCase());
  if (cats.includes("game")) return "Games";
  if (cats.includes("graphics")) return "Graphics";
  if (cats.includes("development")) return "Development";
  if (cats.includes("office")) return "Productivity";
  if (cats.includes("audiovideo")) return "Multimedia";
  if (cats.includes("science") || cats.includes("education")) {
    return "Science";
  }
  return "Utilities";
}

export const CATEGORY_ITEMS: Array<{
  id: AppGenreCategory;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: "Games", label: "Games", icon: <Gamepad2Icon className="size-4" /> },
  {
    id: "Graphics",
    label: "Graphics",
    icon: <PaletteIcon className="size-4" />,
  },
  {
    id: "Development",
    label: "Development",
    icon: <Code2Icon className="size-4" />,
  },
  {
    id: "Productivity",
    label: "Productivity",
    icon: <BriefcaseIcon className="size-4" />,
  },
  {
    id: "Multimedia",
    label: "Multimedia",
    icon: <MusicIcon className="size-4" />,
  },
  {
    id: "Science",
    label: "Science",
    icon: <FlaskConicalIcon className="size-4" />,
  },
  {
    id: "Utilities",
    label: "Utilities",
    icon: <WrenchIcon className="size-4" />,
  },
];

export function parsePackagePayload(
  payload: string | undefined,
): { format: "deb" | "flatpak"; path: string } | null {
  const match = payload?.match(/^install:(deb|flatpak):(.+)$/);
  return match ? { format: match[1] as "deb" | "flatpak", path: match[2] ?? "" } : null;
}

export const SOURCE_TOGGLES: ReadonlyArray<{
  key: keyof SoftwareSourcesState;
  label: () => string;
}> = [
  { key: "webApps", label: () => _("Web Apps") },
  { key: "flatpak", label: () => _("Flatpak") },
  { key: "system", label: () => _("System (Debian)") },
  { key: "webExtensions", label: () => _("Web Extensions") },
  { key: "desktopPlugins", label: () => _("Desktop Plugins") },
  { key: "fonts", label: () => _("Fonts") },
];

