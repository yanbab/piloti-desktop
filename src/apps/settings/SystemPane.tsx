import * as React from "react";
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
import { useWindowActions } from "@/ui/context/DesktopStateContext";
import { cn } from "@/core/util/utils";

const DESKTOP_TOOLS: readonly {
  bin: string;
  pkg: string;
  title: string;
  description: string;
  /**
   * Environment for this tool only. GNOME Settings hides its panels and may exit
   * when XDG_CURRENT_DESKTOP (`Piloti:GNOME` here) is not just `GNOME`.
   */
  env?: Record<string, string>;
}[] = [
  {
    bin: "gnome-control-center",
    pkg: "gnome-control-center",
    title: "GNOME Settings",
    description: "Official GNOME system & GTK configuration",
    env: { XDG_CURRENT_DESKTOP: "GNOME" },
  },
  {
    bin: "qt6ct",
    pkg: "qt6ct",
    title: "Qt 6 Settings",
    description: "Qt 6 widget style, fonts & icon theme",
  },
  {
    bin: "qt5ct",
    pkg: "qt5ct",
    title: "Qt 5 Settings",
    description: "Qt 5 widget style, fonts & icon theme",
  },
  {
    bin: "dconf-editor",
    pkg: "dconf-editor",
    title: "dconf Editor",
    description: "Browse and edit GSettings / dconf keys",
  },
  {
    bin: "pavucontrol",
    pkg: "pavucontrol",
    title: "Volume Control",
    description: "PipeWire & PulseAudio streams and devices",
  },
  {
    bin: "blueman-manager",
    pkg: "blueman",
    title: "Bluetooth Manager",
    description: "Manage paired Bluetooth devices",
  },
];

export function SystemPane() {
  const piloti = usePiloti();
  const { systemServices, simulatedHardware } = useCapabilities();
  const { launchApp } = useWindowActions();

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

  const refreshTools = React.useCallback(() => {
    if (!systemServices) {
      setAvailableTools(new Set());
      return;
    }
    void probeAvailableCommands(
      piloti,
      DESKTOP_TOOLS.map((t) => t.bin),
    ).then((found) => setAvailableTools(found));
  }, [piloti, systemServices]);

  const [failedTools, setFailedTools] = React.useState<ReadonlySet<string>>(() => new Set());
  const openTool = React.useCallback(
    (tool: (typeof DESKTOP_TOOLS)[number]) => {
      setFailedTools((prev) => {
        if (!prev.has(tool.bin)) return prev;
        const next = new Set(prev);
        next.delete(tool.bin);
        return next;
      });
      launchDesktopCommand(piloti, [tool.bin], {
        extraEnv: tool.env,
        // The program started and ended with an error: say so instead of nothing.
        onFailed: () => setFailedTools((prev) => new Set(prev).add(tool.bin)),
      });
    },
    [piloti],
  );

  // After "Install" the package manager runs in another window: re-read when the
  // user comes back and every few seconds meanwhile.
  const [waitingInstall, setWaitingInstall] = React.useState(false);
  React.useEffect(() => {
    const onBack = () => refreshTools();
    window.addEventListener("focus", onBack);
    document.addEventListener("visibilitychange", onBack);
    return () => {
      window.removeEventListener("focus", onBack);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [refreshTools]);
  React.useEffect(() => {
    if (!waitingInstall) return;
    const poll = window.setInterval(refreshTools, 3000);
    const stop = window.setTimeout(() => setWaitingInstall(false), 10 * 60 * 1000);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(stop);
    };
  }, [waitingInstall, refreshTools]);
  React.useEffect(() => {
    if (waitingInstall && DESKTOP_TOOLS.every((t) => availableTools.has(t.bin))) setWaitingInstall(false);
  }, [availableTools, waitingInstall]);

  React.useEffect(() => {
    let alive = true;
    void probeComputerInfo(piloti, simulatedHardware).then((res) => {
      if (alive) setInfo(res);
    });
    refreshTools();
    return () => {
      alive = false;
    };
  }, [piloti, simulatedHardware, refreshTools]);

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
        <GroupedFormSectionTitle>{_("Desktop Tools")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {DESKTOP_TOOLS.map((tool) => {
            const installed = availableTools.has(tool.bin);
            return (
              <GroupedFormRow key={tool.bin}>
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{_(tool.title)}</GroupedFormRowTitle>
                  <GroupedFormRowDescription>
                    {failedTools.has(tool.bin)
                      ? _("Could not start. Run it from a terminal to see the error.")
                      : _(tool.description)}
                  </GroupedFormRowDescription>
                </GroupedFormRowLabel>
                <GroupedFormRowControl>
                  {installed ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openTool(tool)}
                    >
                      {_("Open")}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      disabled={!systemServices}
                      onClick={() => {
                        setWaitingInstall(true);
                        launchApp("applications", { payload: `apt://${tool.pkg}`, forceNew: true });
                      }}
                    >
                      {_("Install")}
                    </Button>
                  )}
                </GroupedFormRowControl>
              </GroupedFormRow>
            );
          })}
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
