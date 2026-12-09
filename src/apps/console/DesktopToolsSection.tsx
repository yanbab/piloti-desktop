/** Other programs that configure the desktop, offered for install when missing. */
import * as React from "react";
import { _ } from "@/core/util/i18n";
import { usePiloti } from "@/platform/shared/piloti";
import { launchDesktopCommand, probeAvailableCommands } from "@/platform/shared/system-commands";
import { Button } from "@/ui/components/ui/button";
import {
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";
import { useWindowActions } from "@/ui/context/DesktopStateContext";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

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

export function DesktopToolsSection() {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const { launchApp } = useWindowActions();
  const [availableTools, setAvailableTools] = React.useState<Set<string>>(() => new Set());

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

  React.useEffect(refreshTools, [refreshTools]);

  return (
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
  );
}
