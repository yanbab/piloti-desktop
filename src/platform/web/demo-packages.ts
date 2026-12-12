/** The demo's packages: what dpkg lists on a real Piloti installation, and a few to install. */
import { DESKTOP_PACKAGES } from "@/core/packages/apt-parse";
import type { PackageEntry } from "@/core/ports/package-source";
import { flathubIconUrl } from "@/core/packages/flatpak";
import list from "./demo-packages.json";

/** Flathub's icons: the demo has no icon theme with these. */
const FLATHUB_IDS: Record<string, string> = {
  chromium: "org.chromium.Chromium",
  nautilus: "org.gnome.NautilusDevel",
  "firefox-esr": "org.mozilla.firefox",
  gimp: "org.gimp.GIMP",
  inkscape: "org.inkscape.Inkscape",
  vlc: "org.videolan.VLC",
  geeqie: "org.geeqie.Geeqie",
};
const iconOf = (id: string) => (FLATHUB_IDS[id] ? { iconUrl: flathubIconUrl(FLATHUB_IDS[id]) } : {});

/** Their application's name and icon. */
const APPS: Record<string, [name: string, icon: string]> = {
  "nautilus": [
    "Files",
    "org.gnome.Nautilus"
  ],
  "pcmanfm": [
    "PCMan File Manager",
    "system-file-manager"
  ],
  "chromium": [
    "Chromium Web Browser",
    "chromium"
  ],
  "qt6ct": [
    "Qt6 Settings",
    "preferences-desktop-theme"
  ],
  "piloti-desktop": [
    "piloti-desktop",
    "piloti-desktop"
  ],
  "pcmanfm-qt": [
    "PCManFM-Qt File Manager",
    "system-file-manager"
  ]
};

export const DPKG_PACKAGES: PackageEntry[] = (list as [string, string, number, string][]).map(
  ([id, version, essential, summary]) => {
    const app = APPS[id];
    const protection = essential ? "essential" : DESKTOP_PACKAGES.has(id) ? "desktop" : undefined;
    return {
      source: "debian",
      id,
      name: app?.[0] ?? id,
      version,
      summary,
      installed: true,
      kind: app ? "app" : "other",
      ...(app ? { icon: app[1], launchId: id, ...iconOf(id) } : {}),
      ...(protection ? { protection } : {}),
    };
  },
);

const available = (id: string, version: string, summary: string, kind: PackageEntry["kind"] = "app"): PackageEntry => ({
  source: "debian",
  id,
  name: id,
  version,
  summary,
  installed: false,
  kind,
  ...(kind === "app" ? { icon: id, ...iconOf(id) } : {}),
});

export const DEBIAN_REPOSITORY: PackageEntry[] = [
  available("gimp", "3.2.8-1+b1", "GNU Image Manipulation Program"),
  available("gimp-data", "3.2.8-1", "Data files for GIMP", "other"),
  available("libgimp-3.0-0", "3.2.8-1+b1", "Libraries for the GNU Image Manipulation Program", "other"),
  available("vlc", "3.0.24-6", "multimedia player and streamer"),
  available("inkscape", "1.4.3-1", "vector-based drawing program"),
  available("firefox-esr", "153.9.0esr-1", "Mozilla Firefox web browser - Extended Support Release (ESR)"),
  available("geeqie", "2.6-1", "image viewer using GTK+"),
  available("htop", "3.5.3-1", "interactive processes viewer", "other"),
  available("broken-demo", "1.0-1", "a package whose installation fails, to see it in the demo"),
];
