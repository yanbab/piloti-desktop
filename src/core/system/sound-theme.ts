/** XDG sound themes (`sounds/<theme>/index.theme`). */
import type { XdgFileReader } from "@/core/xdg/xdg-basedir";
import type { SoundThemeEventId } from "@/core/system/sound-effects";

export const SOUND_THEME_DIRS: readonly string[] = [
  ".local/share/sounds",
  "/usr/local/share/sounds",
  "/usr/share/sounds",
];

/** The theme file names of Piloti's events, the closest first. */
export const SOUND_EVENT_NAMES: Record<SoundThemeEventId, readonly string[]> = {
  alert: ["dialog-warning", "bell"],
  "trash-empty": ["trash-empty"],
  screenshot: ["screen-capture", "camera-shutter"],
  "volume-pop": ["audio-volume-change"],
};

export interface SoundThemeInfo {
  id: string;
  name: string;
}

export async function listSoundThemes(files: XdgFileReader): Promise<SoundThemeInfo[]> {
  const found = new Map<string, string>();
  for (const base of SOUND_THEME_DIRS) {
    const listing = await files.readDir(base);
    for (const entry of listing.match({ Ok: (list) => list, Err: () => [] })) {
      if (found.has(entry.name)) continue;
      const index = await files.readText(`${base}/${entry.name}/index.theme`);
      const text = index.match({ Ok: (t) => t, Err: () => "" });
      if (!text.trim() || /^Hidden=true/m.test(text)) continue;
      found.set(entry.name, /^Name=(.+)$/m.exec(text)?.[1]?.trim() ?? entry.name);
    }
  }
  return [...found].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The sound server's name for our own event sounds, so they aren't listed among the apps. */
export const EVENT_SOUND_CLIENT = "piloti-event-sound";
