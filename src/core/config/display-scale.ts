/**
 * Pure helpers for reading and updating per-display HiDPI scale profiles
 * in Domicile's `~/.config/piloti/domicile.json`.
 */

export const DISPLAY_SCALE_OPTIONS = [
  { value: 1, label: "100%" },
  { value: 1.25, label: "125%" },
  { value: 1.5, label: "150%" },
  { value: 2, label: "200% (HiDPI)" },
] as const;

export const PILOTI_SCALE_PROFILE_NAME = "piloti-scale";

interface DomicileDisplayEntry {
  display: string;
  scale: number;
}

interface DomicileOutputProfile {
  name?: string;
  displays?: unknown;
  [key: string]: unknown;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Reads configured display scales from `domicile.json` (`output.profiles`).
 * Prefers the Piloti-managed `"piloti-scale"` profile, falling back to `"hidpi"`.
 */
export function readDisplayScalesFromDomicileConfig(existing: string): Record<string, number> {
  let root: unknown;
  try {
    root = JSON.parse(existing);
  } catch {
    return {};
  }
  if (!isPlainObject(root) || !isPlainObject(root.output)) return {};
  const profiles = Array.isArray(root.output.profiles) ? root.output.profiles : [];
  const target =
    profiles.find((p) => isPlainObject(p) && p.name === PILOTI_SCALE_PROFILE_NAME) ??
    profiles.find((p) => isPlainObject(p) && p.name === "hidpi");
  if (!isPlainObject(target) || !Array.isArray(target.displays)) return {};

  const out: Record<string, number> = {};
  for (const entry of target.displays) {
    if (!isPlainObject(entry)) continue;
    const name = typeof entry.display === "string" ? entry.display.trim() : "";
    const scale = typeof entry.scale === "number" && Number.isFinite(entry.scale) && entry.scale > 0
      ? entry.scale
      : null;
    if (name && scale !== null) {
      out[name] = scale;
    }
  }
  return out;
}

/**
 * Updates `displayName`'s scale in the `"piloti-scale"` profile of `domicile.json`,
 * preserving all other keys and user-defined profiles.
 * Returns `existing` unchanged if `existing` is not a valid JSON object.
 */
export function writeDisplayScaleToDomicileConfig(
  existing: string,
  displayName: string,
  scale: number,
): string {
  const cleanName = displayName.trim();
  if (!cleanName || !Number.isFinite(scale) || scale <= 0) return existing;

  let root: unknown;
  try {
    root = JSON.parse(existing);
  } catch {
    return existing;
  }
  if (!isPlainObject(root)) return existing;

  const output: Record<string, unknown> = isPlainObject(root.output) ? { ...root.output } : {};
  const rawProfiles = Array.isArray(output.profiles) ? output.profiles : [];
  const profiles: DomicileOutputProfile[] = rawProfiles.filter(isPlainObject).map((p) => ({ ...p }));

  const idx = profiles.findIndex((p) => p.name === PILOTI_SCALE_PROFILE_NAME);
  const currentProfile: DomicileOutputProfile =
    idx >= 0 ? { ...profiles[idx] } : { name: PILOTI_SCALE_PROFILE_NAME, displays: [] };

  const existingDisplays = Array.isArray(currentProfile.displays)
    ? currentProfile.displays.filter(isPlainObject)
    : [];
  const nextDisplays: DomicileDisplayEntry[] = [];
  let replaced = false;
  for (const entry of existingDisplays) {
    if (entry.display === cleanName) {
      nextDisplays.push({ ...entry, display: cleanName, scale });
      replaced = true;
    } else if (typeof entry.display === "string" && typeof entry.scale === "number") {
      nextDisplays.push({ ...(entry as Record<string, unknown>), display: entry.display, scale: entry.scale });
    }
  }
  if (!replaced) {
    nextDisplays.push({ display: cleanName, scale });
  }

  currentProfile.displays = nextDisplays;
  if (idx >= 0) {
    profiles[idx] = currentProfile;
  } else {
    profiles.push(currentProfile);
  }

  output.profiles = profiles;
  return `${JSON.stringify({ ...root, output }, null, 2)}\n`;
}

