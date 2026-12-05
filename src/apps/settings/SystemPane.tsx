import * as React from "react";
import { ExternalLinkIcon } from "lucide-react";
import { usePiloti } from "@/platform/shared/piloti";
import {
  launchDesktopCommand,
  probeAvailableCommands,
} from "@/platform/shared/system-commands";
import {
  type ComputerInfo,
  formatRenderingLabel,
  probeComputerInfo,
} from "@/platform/shared/system-info";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { PILOTI_BUILD, PILOTI_VERSION } from "@/core/util/version";
import { Button } from "@/ui/components/ui/button";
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

const DESKTOP_TOOLS: readonly {
  bin: string;
  title: string;
  description: string;
}[] = [
  {
    bin: "gnome-control-center",
    title: "GNOME Settings",
    description: "Official GNOME system & GTK configuration",
  },
  {
    bin: "qt6ct",
    title: "Qt 6 Settings",
    description: "Qt 6 widget style, fonts & icon theme",
  },
  {
    bin: "qt5ct",
    title: "Qt 5 Settings",
    description: "Qt 5 widget style, fonts & icon theme",
  },
  {
    bin: "dconf-editor",
    title: "dconf Editor",
    description: "Browse and edit GSettings / dconf keys",
  },
  {
    bin: "pavucontrol",
    title: "Volume Control",
    description: "PipeWire & PulseAudio streams and devices",
  },
  {
    bin: "blueman-manager",
    title: "Bluetooth Manager",
    description: "Manage paired Bluetooth devices",
  },
];

export function SystemPane() {
  const piloti = usePiloti();
  const { systemServices, simulatedHardware } = useCapabilities();

  const [preference, setPreference] = React.useState<LocalePreference>(() =>
    getLocalePreference(),
  );
  const [info, setInfo] = React.useState<ComputerInfo | null>(null);
  const [availableTools, setAvailableTools] = React.useState<Set<string>>(
    () => new Set(),
  );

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
    if (systemServices) {
      void probeAvailableCommands(
        piloti,
        DESKTOP_TOOLS.map((t) => t.bin),
      ).then((found) => {
        if (alive) setAvailableTools(found);
      });
    } else {
      setAvailableTools(new Set());
    }
    return () => {
      alive = false;
    };
  }, [piloti, systemServices, simulatedHardware]);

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

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Desktop Tools")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {DESKTOP_TOOLS.map((tool) => {
            const installed = availableTools.has(tool.bin);
            return (
              <GroupedFormRow
                key={tool.bin}
                className={cn(!installed && "opacity-50")}
              >
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{_(tool.title)}</GroupedFormRowTitle>
                  <GroupedFormRowDescription>
                    {_(tool.description)}
                  </GroupedFormRowDescription>
                </GroupedFormRowLabel>
                <GroupedFormRowControl>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!installed}
                    onClick={() => void launchDesktopCommand(piloti, [tool.bin])}
                  >
                    <ExternalLinkIcon className="mr-1.5 size-3.5" />
                    {_("Open")}
                  </Button>
                </GroupedFormRowControl>
              </GroupedFormRow>
            );
          })}
        </GroupedFormGroup>
      </GroupedFormSection>
    </GroupedForm>
  );
}
