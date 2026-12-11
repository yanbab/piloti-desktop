import * as React from "react";
import {
  GroupedForm,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/components/ui/select";
import { Slider } from "@/ui/components/ui/slider";
import { Switch } from "@/ui/components/ui/switch";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { usePiloti } from "@/platform/shared/piloti";
import { hardware } from "@/platform/shared/hardware";
import { playEventSound } from "@/platform/shared/event-sounds";
import { hostFiles } from "@/core/files/host-files";
import { listSoundThemes, type SoundThemeInfo } from "@/core/system/sound-theme";
import type { AudioState } from "@/core/ports/hardware";
import { _ } from "@/core/util/i18n";

/** A volume that is sent when the slider is let go. */
function VolumeRow({
  title,
  value,
  max,
  muted,
  onCommit,
  onMute,
}: {
  title: string;
  value: number;
  max: number;
  muted?: boolean;
  onCommit: (value: number) => void;
  onMute?: (muted: boolean) => void;
}) {
  const [dragged, setDragged] = React.useState<number>();
  const shown = Math.min(max, dragged ?? value);
  const first = (v: number | readonly number[]) => (typeof v === "number" ? v : v[0]!);
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{title}</GroupedFormRowTitle>
      </GroupedFormRowLabel>
      <GroupedFormRowControl className="gap-3">
        <div className="w-40">
          <Slider
            aria-label={title}
            disabled={muted}
            min={0}
            max={max}
            step={1}
            value={[shown]}
            onValueChange={(v) => setDragged(first(v))}
            onValueCommitted={(v) => {
              setDragged(undefined);
              onCommit(first(v));
            }}
          />
        </div>
        <GroupedFormRowDescription>{`${shown} %`}</GroupedFormRowDescription>
        {onMute && <Switch aria-label={_("Sound on")} checked={!muted} onCheckedChange={(on) => onMute(!on)} />}
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}

function ChoiceRow({
  title,
  value,
  items,
  onChange,
}: {
  title: string;
  value: string;
  items: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel className="shrink-0">
        <GroupedFormRowTitle>{title}</GroupedFormRowTitle>
      </GroupedFormRowLabel>
      <GroupedFormRowControl className="min-w-0">
        <Select value={value} items={[...items]} onValueChange={(next) => next != null && onChange(String(next))}>
          <SelectTrigger variant="borderless" aria-label={title} className="max-w-72 min-w-0 *:data-[slot=select-value]:truncate">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}

export function SoundPane() {
  const piloti = usePiloti();
  const settings = useDesktopSettings([
    "volume", "muted", "soundTheme", "eventSounds", "soundEffectsVolume", "soundOverAmplification",
  ]);
  const updateSettings = useUpdateSettings();
  const [audio, setAudio] = React.useState<AudioState>();
  const [themes, setThemes] = React.useState<SoundThemeInfo[]>([]);
  React.useEffect(() => hardware().audio.watch(piloti, setAudio), [piloti]);
  React.useEffect(() => {
    let cancelled = false;
    void listSoundThemes(hostFiles(piloti)).then((found) => {
      if (!cancelled) setThemes(found);
    });
    return () => {
      cancelled = true;
    };
  }, [piloti]);

  const volume = audio?.volume ?? settings.volume;
  const muted = audio?.muted ?? settings.muted;
  const max = settings.soundOverAmplification ? 150 : 100;
  const setOutput = (next: number, mute: boolean) => {
    updateSettings({ volume: next, muted: mute });
    void hardware().audio.set(piloti, next, mute);
  };
  const outputs = (audio?.sinks ?? []).map((s) => ({ value: s.name, label: s.description }));
  const themeItems = (themes.length ? themes : [{ id: "freedesktop", name: "Freedesktop" }]).map((t) => ({
    value: t.id,
    label: t.name,
  }));

  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Output")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {outputs.length > 0 && (
            <ChoiceRow
              title={_("Output Device")}
              value={audio!.sinks.find((s) => s.active)?.name ?? outputs[0]!.value}
              items={outputs}
              onChange={(name) => void hardware().audio.setDefaultSink(piloti, name)}
            />
          )}
          <VolumeRow
            title={_("Volume")}
            value={volume}
            max={max}
            muted={muted}
            onCommit={(next) => setOutput(next, muted)}
            onMute={(mute) => setOutput(volume, mute)}
          />
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Over-Amplification")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>{_("Allows more than 100%, with some distortion.")}</GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.soundOverAmplification}
                onCheckedChange={(on) => {
                  updateSettings({ soundOverAmplification: Boolean(on) });
                  if (!on && volume > 100) setOutput(100, muted);
                }}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Applications")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {audio?.streams.length ? (
            audio.streams.map((stream) => (
              <VolumeRow
                key={stream.id}
                title={stream.name}
                value={stream.volume}
                max={max}
                muted={stream.muted}
                onCommit={(next) => void hardware().audio.setStream(piloti, stream.id, next, stream.muted)}
                onMute={(mute) => void hardware().audio.setStream(piloti, stream.id, stream.volume, mute)}
              />
            ))
          ) : (
            <GroupedFormRow>
              <GroupedFormRowDescription>{_("No application is playing sound.")}</GroupedFormRowDescription>
            </GroupedFormRow>
          )}
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("System Sounds")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Event Sounds")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.eventSounds}
                onCheckedChange={(on) => updateSettings({ eventSounds: Boolean(on) })}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
          <ChoiceRow
            title={_("Sound Theme")}
            value={settings.soundTheme}
            items={themeItems}
            onChange={(soundTheme) => {
              updateSettings({ soundTheme });
              playEventSound(piloti, "alert", { ...settings, volume, muted, soundTheme });
            }}
          />
          <VolumeRow
            title={_("System Sounds Volume")}
            value={settings.soundEffectsVolume}
            max={100}
            muted={!settings.eventSounds}
            onCommit={(soundEffectsVolume) => {
              updateSettings({ soundEffectsVolume });
              playEventSound(piloti, "volume-pop", { ...settings, volume, muted, soundEffectsVolume });
            }}
          />
        </GroupedFormGroup>
      </GroupedFormSection>
    </GroupedForm>
  );
}
