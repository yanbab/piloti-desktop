/**
 * Event sounds: on Linux the file of the chosen XDG sound theme through
 * `paplay` (the freedesktop theme fills the gaps), in the demo a synthesized cue.
 */
import { playSoundThemeEvent, type SoundThemeEventId } from "@/core/system/sound-effects";
import { EVENT_SOUND_CLIENT, SOUND_EVENT_NAMES } from "@/core/system/sound-theme";
import { getEngine } from "@/core/ports/engine";
import type { Piloti } from "@/platform/shared/piloti";

export interface EventSoundSettings {
  volume: number;
  muted: boolean;
  eventSounds: boolean;
  soundTheme: string;
  soundEffectsVolume: number;
}

/** `$1` theme, `$2` paplay volume, then the event's names. */
const PLAY = [
  't=$1 v=$2 c=$3; shift 3',
  'for theme in "$t" freedesktop; do for name; do',
  'for base in "$HOME/.local/share/sounds" /usr/local/share/sounds /usr/share/sounds; do',
  'for f in "$base/$theme/stereo/$name".oga "$base/$theme/stereo/$name".ogg "$base/$theme/stereo/$name".wav; do',
  '[ -f "$f" ] && exec paplay --client-name="$c" --volume="$v" "$f"',
  "done; done; done; done",
].join("\n");

export function playEventSound(
  piloti: { processes: Pick<Piloti["processes"], "run"> },
  event: SoundThemeEventId,
  settings: EventSoundSettings,
): void {
  if (!settings.eventSounds) return;
  if (!getEngine().capabilities.systemServices) {
    void playSoundThemeEvent(event, (settings.volume * settings.soundEffectsVolume) / 100, settings.muted);
    return;
  }
  // The output's own volume and mute apply to the stream.
  const volume = String(Math.round((settings.soundEffectsVolume / 100) * 65536));
  void piloti.processes
    .run(["sh", "-c", PLAY, "sh", settings.soundTheme, volume, EVENT_SOUND_CLIENT, ...SOUND_EVENT_NAMES[event]])
    .catch(() => undefined);
}
