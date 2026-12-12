import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import {
  type ComputerInfo,
  formatRenderingLabel,
  probeComputerInfo,
} from "@/platform/shared/system-info";
import {
  readDisplayManagerState,
  setDisplayManager,
} from "@/platform/shared/system-commands";
import type { DisplayManagerState } from "@/core/system/display-managers";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { Switch } from "@/ui/components/ui/switch";
import { formatMenuShortcut } from "@/core/windows/menu-shortcuts";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { PILOTI_BUILD, PILOTI_VERSION } from "@/core/util/version";
import {
  GroupedForm,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowError,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/ui/components/ui/select";
import {
  _,
  getLocalePreference,
  getSystemLocale,
  type LocalePreference,
  setLocale,
  subscribeLocale,
} from "@/core/util/i18n";

export function SystemPane() {
  const piloti = usePiloti();
  const { simulatedHardware } = useCapabilities();
  const { appScopes, clipboardHistory, computerModel, soundOverAmplification, volume } = useDesktopSettings(["appScopes", "clipboardHistory", "computerModel", "soundOverAmplification", "volume"]);
  const updateSettings = useUpdateSettings();

  const [preference, setPreference] = React.useState<LocalePreference>(() =>
    getLocalePreference(),
  );
  const [info, setInfo] = React.useState<ComputerInfo | null>(null);
  const [dmState, setDmState] = React.useState<DisplayManagerState | null>(null);
  const [dmSaving, setDmSaving] = React.useState(false);
  const [dmError, setDmError] = React.useState<string | null>(null);
  const [dmSwitched, setDmSwitched] = React.useState(false);

  React.useEffect(() => {
    return subscribeLocale(() => {
      setPreference(getLocalePreference());
    });
  }, []);

  React.useEffect(() => {
    let alive = true;
    void probeComputerInfo(piloti, simulatedHardware).then((res) => {
      if (alive) setInfo(res);
    });
    void readDisplayManagerState(piloti).then((res) => {
      if (alive) setDmState(res);
    });
    return () => {
      alive = false;
    };
  }, [piloti, simulatedHardware]);

  const handleDisplayManagerChange = async (nextId: string) => {
    if (!dmState || dmSaving || nextId === dmState.currentId) return;
    const option = dmState.installed.find((opt) => opt.id === nextId);
    if (!option) return;

    setDmSaving(true);
    setDmError(null);
    try {
      const err = await setDisplayManager(piloti, option);
      const refreshed = await readDisplayManagerState(piloti);
      setDmState(refreshed);
      if (err) {
        setDmError(err);
      } else if (refreshed.currentId === option.id) {
        setDmSwitched(true);
      }
    } finally {
      setDmSaving(false);
    }
  };

  const systemLocale = getSystemLocale();
  const systemLanguageName =
    systemLocale === "fr"
      ? "Français"
      : systemLocale === "es"
        ? "Español"
        : "English";
  const defaultLabel = `${_("Default")} (${systemLanguageName})`;

  const languageItems = [
    { value: "default" as const, label: defaultLabel },
    { value: "en" as const, label: _("English") },
    { value: "fr" as const, label: _("French") },
    { value: "es" as const, label: _("Spanish") },
  ];

  const infoRows: { label: string; value: string }[] = [
    { label: "Piloti Desktop", value: `${PILOTI_VERSION} (${PILOTI_BUILD})` },
    {
      label: "Operating System",
      value: info
        ? info.kernel
          ? `${info.osName} · ${info.kernel}`
          : info.osName
        : "…",
    },
    { label: "Processor", value: info?.processor ?? "…" },
    { label: "Memory", value: info?.memory ?? "…" },
    { label: "Graphics", value: info?.graphics ?? "…" },
    { label: "Rendering", value: formatRenderingLabel(info?.rendering, _) },
  ];

  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Language")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Select
                value={preference}
                items={languageItems}
                onValueChange={(val) => {
                  if (val === "default" || val === "en" || val === "fr" || val === "es") {
                    setLocale(val);
                    setPreference(getLocalePreference());
                  }
                }}
              >
                <SelectTrigger variant="borderless">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">{defaultLabel}</SelectItem>
                  <SelectSeparator />
                  <SelectItem value="en">{_("English")}</SelectItem>
                  <SelectItem value="fr">{_("French")}</SelectItem>
                  <SelectItem value="es">{_("Spanish")}</SelectItem>
                </SelectContent>
              </Select>
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Display Manager")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>
                {dmSwitched
                  ? _("Saved. Restart the computer to use the new display manager.")
                  : dmState && dmState.installed.length === 1
                    ? _("Only one display manager is installed.")
                    : _("Login screen used at startup. Takes effect on next restart.")}
              </GroupedFormRowDescription>
              {dmError && <GroupedFormRowError>{dmError}</GroupedFormRowError>}
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              {dmState === null ? (
                <span className="text-xs opacity-80">…</span>
              ) : dmState.installed.length === 0 ? (
                <span className="text-xs opacity-80">{_("No display manager detected.")}</span>
              ) : (
                <Select
                  value={dmState.currentId ?? ""}
                  items={dmState.installed.map((dm) => ({
                    value: dm.id,
                    label: dm.label,
                  }))}
                  disabled={dmSaving || dmState.installed.length < 2}
                  onValueChange={(val) => {
                    if (typeof val === "string" && val) {
                      void handleDisplayManagerChange(val);
                    }
                  }}
                >
                  <SelectTrigger variant="borderless">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {dmState.installed.map((dm) => (
                      <SelectItem key={dm.id} value={dm.id}>
                        {dmSaving && dm.id !== dmState.currentId ? _("Switching…") : dm.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Sound")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Over-Amplification")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>{_("Allows more than 100%, with some distortion.")}</GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={soundOverAmplification}
                onCheckedChange={(on) => {
                  updateSettings({
                    soundOverAmplification: Boolean(on),
                    ...(!on && volume > 100 ? { volume: 100 } : {}),
                  });
                }}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Clipboard")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Keep Clipboard History")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>
                {_(
                  "%s lists what you copied, until you log out.",
                  formatMenuShortcut("Meta+Shift+V", computerModel === "mac" ? "mac" : "pc"),
                )}
              </GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch checked={clipboardHistory} onCheckedChange={(on) => updateSettings({ clipboardHistory: Boolean(on) })} />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Performance")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Separate CPU group for apps")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>{_("Keeps the desktop responsive under load. Applies to apps opened from now on.")}</GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch checked={appScopes} onCheckedChange={(on) => updateSettings({ appScopes: Boolean(on) })} />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("About")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {infoRows.map((row) => (
            <GroupedFormRow key={row.label}>
              <GroupedFormRowLabel>
                <GroupedFormRowTitle>{_(row.label)}</GroupedFormRowTitle>
              </GroupedFormRowLabel>
              <GroupedFormRowControl>
                <span className="text-xs opacity-80">{row.value}</span>
              </GroupedFormRowControl>
            </GroupedFormRow>
          ))}
        </GroupedFormGroup>
      </GroupedFormSection>
    </GroupedForm>
  );
}
