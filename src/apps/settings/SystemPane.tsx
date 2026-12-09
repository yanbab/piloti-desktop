import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import {
  type ComputerInfo,
  formatRenderingLabel,
  probeComputerInfo,
} from "@/platform/shared/system-info";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { PILOTI_BUILD, PILOTI_VERSION } from "@/core/util/version";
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
import { cn } from "@/core/util/utils";

export function SystemPane() {
  const piloti = usePiloti();
  const { simulatedHardware } = useCapabilities();

  const [preference, setPreference] = React.useState<LocalePreference>(() =>
    getLocalePreference(),
  );
  const [info, setInfo] = React.useState<ComputerInfo | null>(null);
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
    return () => {
      alive = false;
    };
  }, [piloti, simulatedHardware]);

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
