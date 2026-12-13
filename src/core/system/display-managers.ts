/**
 * Known Debian display managers and pure parsing helpers for probing /
 * validating display manager state (`core/` stays platform-agnostic).
 */

export interface DisplayManagerSpec {
  /** Canonical identifier (e.g. "greetd", "sddm", "gdm3"). */
  id: string;
  /** Human-readable name shown in Settings. */
  label: string;
  /** Secondary hint (e.g. "Piloti login screen"). */
  subtitle?: string;
  /** Systemd unit names to check (first installed wins). */
  units: readonly string[];
  /** Executable paths to check and write to /etc/X11/default-display-manager. */
  binaries: readonly string[];
  /** Debian package name for debconf `shared/default-display-manager`. */
  debconfPackage: string;
  /** Whether this manager is included in the simulated web demo. */
  demoInstalled?: boolean;
}

export interface DisplayManagerOption {
  id: string;
  label: string;
  subtitle?: string;
  unit: string;
  binary: string;
}

export interface DisplayManagerState {
  /** Installed display managers found on the system. */
  installed: DisplayManagerOption[];
  /** ID of the currently configured display manager, or null if none/unknown. */
  currentId: string | null;
}

/**
 * Known Debian display managers, ordered with Piloti (`greetd`) first,
 * followed by common desktop display managers.
 */
export const KNOWN_DISPLAY_MANAGERS: readonly DisplayManagerSpec[] = [
  {
    id: "greetd",
    label: "Piloti (greetd)",
    subtitle: "Piloti login screen",
    units: ["greetd.service"],
    binaries: ["/usr/sbin/greetd", "/usr/bin/greetd"],
    debconfPackage: "greetd",
    demoInstalled: true,
  },
  {
    id: "sddm",
    label: "SDDM",
    units: ["sddm.service"],
    binaries: ["/usr/bin/sddm", "/usr/sbin/sddm"],
    debconfPackage: "sddm",
    demoInstalled: true,
  },
  {
    id: "gdm3",
    label: "GDM",
    units: ["gdm3.service", "gdm.service"],
    binaries: ["/usr/sbin/gdm3", "/usr/sbin/gdm", "/usr/bin/gdm"],
    debconfPackage: "gdm3",
    demoInstalled: true,
  },
  {
    id: "lightdm",
    label: "LightDM",
    units: ["lightdm.service"],
    binaries: ["/usr/sbin/lightdm", "/usr/bin/lightdm"],
    debconfPackage: "lightdm",
  },
  {
    id: "lxdm",
    label: "LXDM",
    units: ["lxdm.service"],
    binaries: ["/usr/sbin/lxdm", "/usr/bin/lxdm"],
    debconfPackage: "lxdm",
  },
  {
    id: "ly",
    label: "Ly",
    units: ["ly.service"],
    binaries: ["/usr/bin/ly", "/usr/sbin/ly"],
    debconfPackage: "ly",
  },
  {
    id: "xdm",
    label: "XDM",
    units: ["xdm.service"],
    binaries: ["/usr/bin/xdm", "/usr/sbin/xdm"],
    debconfPackage: "xdm",
  },
  {
    id: "slim",
    label: "SLiM",
    units: ["slim.service"],
    binaries: ["/usr/bin/slim", "/usr/sbin/slim"],
    debconfPackage: "slim",
  },
];

/** Normalizes a unit name like `gdm3.service` or `/lib/systemd/system/sddm.service` to `gdm3` / `sddm`. */
export function normalizeDmUnitName(raw: string): string {
  const base = raw.trim().split("/").pop() ?? "";
  return base.replace(/\.service$/, "");
}

/** Finds a known display manager spec by id, unit name, or binary path. */
export function findDisplayManagerSpec(idOrUnitOrBin: string): DisplayManagerSpec | undefined {
  const trimmed = idOrUnitOrBin.trim();
  if (!trimmed) return undefined;
  const unitBase = normalizeDmUnitName(trimmed);
  return KNOWN_DISPLAY_MANAGERS.find(
    (spec) =>
      spec.id === trimmed ||
      spec.id === unitBase ||
      spec.units.some((u) => normalizeDmUnitName(u) === unitBase) ||
      spec.binaries.includes(trimmed),
  );
}

/**
 * Parses output from the native display-manager probe script.
 * Format:
 *   symlink=<resolved unit name or path, e.g. greetd.service>
 *   default=<contents of /etc/X11/default-display-manager, e.g. /usr/sbin/greetd>
 *   dm.<id>=<unit>:<binary>   (for each installed known DM)
 */
export function parseDisplayManagerProbe(stdout: string): DisplayManagerState {
  const map = new Map<string, string>();
  for (const line of stdout.split("\n")) {
    const idx = line.indexOf("=");
    if (idx > 0) {
      map.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim());
    }
  }

  const installed: DisplayManagerOption[] = [];
  for (const spec of KNOWN_DISPLAY_MANAGERS) {
    const val = map.get(`dm.${spec.id}`);
    if (!val) continue;
    const colon = val.indexOf(":");
    const unit = (colon >= 0 ? val.slice(0, colon) : val).trim();
    const binary = (colon >= 0 ? val.slice(colon + 1) : "").trim() || (spec.binaries[0] ?? "");
    if (!unit) continue;
    installed.push({
      id: spec.id,
      label: spec.label,
      ...(spec.subtitle ? { subtitle: spec.subtitle } : {}),
      unit,
      binary,
    });
  }

  const symlinkRaw = map.get("symlink") ?? "";
  const defaultRaw = map.get("default") ?? "";

  let currentId: string | null = null;
  if (symlinkRaw) {
    const spec = findDisplayManagerSpec(symlinkRaw);
    if (spec && installed.some((i) => i.id === spec.id)) {
      currentId = spec.id;
    } else {
      // Unknown display manager currently active via display-manager.service symlink
      const unitBase = normalizeDmUnitName(symlinkRaw);
      if (unitBase) {
        currentId = unitBase;
        if (!installed.some((i) => i.id === unitBase)) {
          installed.push({
            id: unitBase,
            label: unitBase,
            unit: `${unitBase}.service`,
            binary: defaultRaw || `/usr/sbin/${unitBase}`,
          });
        }
      }
    }
  }

  if (!currentId && defaultRaw) {
    const spec = findDisplayManagerSpec(defaultRaw);
    if (spec && installed.some((i) => i.id === spec.id)) {
      currentId = spec.id;
    }
  }

  return { installed, currentId };
}

