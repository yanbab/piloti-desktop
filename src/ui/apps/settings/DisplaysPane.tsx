import * as React from "react";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { useDisplays } from "@domicile-desktop/react/displays";
import { usePiloti } from "@/platform/shared/piloti";
import { Button } from "@/ui/components/ui/button";
import { Segmented } from "@/ui/components/ui/segmented";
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
  useSystemBackends,
  useDesktopSettings,
  useUpdateSettings,
} from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import {
  ComputerHardwareIllustration,
  MonitorHardwareIllustration,
} from "@/ui/shell/dialogs/AboutComputerDialog";
import { DesktopBackgroundLayers } from "@/ui/shell/desktop/DesktopBackgroundLayers";

/** What the header and list show for one screen. */
interface ScreenEntry {
  name: string;
  resolution: string;
  kind: "laptop" | "monitor";
}

/** The web demo adds a pretend external screen, to show a two-screen setup. */
const DEMO_EXTERNAL_SCREEN: ScreenEntry = {
  name: "Studio Display",
  resolution: "2560 × 1440",
  kind: "monitor",
};

export function DisplaysPane() {
  const piloti = usePiloti();
  const displays = useDisplays() ?? [];
  const settings = useDesktopSettings(["activeWorkspace", "workspaceCount", "displayScale"]);
  const updateSettings = useUpdateSettings();
  const { systemServices } = useCapabilities();
  const { pushNotification } = useSystemBackends();
  const [addingVirtual, setAddingVirtual] = React.useState(false);

  const screens: ScreenEntry[] = [
    ...displays.map((d, idx) => ({
      name: d.name,
      resolution: `${d.modeWidth || d.width} × ${d.modeHeight || d.height}`,
      kind: (idx === 0 ? "laptop" : "monitor") as ScreenEntry["kind"],
    })),
    ...(systemServices ? [] : [DEMO_EXTERNAL_SCREEN]),
  ];

  const handleAddVirtualDisplay = async () => {
    if (!systemServices) {
      pushNotification({
        appName: _("Displays"),
        summary: _("Virtual Display (Cast Mode)"),
        body: _(
          "Under Domicile Linux, creates a headless 1920×1080 virtual monitor for TV casting."
        ),
      });
      return;
    }
    setAddingVirtual(true);
    try {
      const res = await piloti.displays.addVirtual({
        name: "Cast-1080p",
        width: 1920,
        height: 1080,
        refreshMhz: 60000,
        scale: 1,
      });
      res.match({
        Ok: (vm) => {
          pushNotification({
            appName: _("Displays"),
            summary: `${_("Virtual Display Added")} (${vm.output})`,
            body: _("1920×1080 @ 60Hz ready for casting."),
          });
        },
        Err: (err) => {
          pushNotification({
            appName: _("Displays"),
            summary: _("Virtual Display Unavailable"),
            body: err.message,
          });
        },
      });
    } finally {
      setAddingVirtual(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Same header strip as Wallpaper: each screen with its wallpaper. */}
      <div
        data-slot="displays-preview"
        className="flex shrink-0 items-end justify-center gap-8 border-b border-ui-separator bg-ui-window/60 px-6 pt-3 pb-4"
      >
        {screens.map((screen) => {
          const Illustration =
            screen.kind === "laptop" ? ComputerHardwareIllustration : MonitorHardwareIllustration;
          return (
            <div key={screen.name} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
              <Illustration
                className="h-24 w-38 shrink-0 drop-shadow-md"
                screenContent={<DesktopBackgroundLayers />}
              />
              <div className="flex min-w-0 flex-col">
                <span className="max-w-44 truncate text-ui-body font-semibold text-ui-label">
                  {screen.name}
                </span>
                <span className="text-ui-caption tabular-nums text-ui-label-secondary">
                  {screen.resolution}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormSectionTitle>
          {_("Connected & Virtual Displays")} ({screens.length})
        </GroupedFormSectionTitle>
        <GroupedFormGroup>
          {screens.map((d, idx) => (
            <GroupedFormRow key={d.name}>
              <GroupedFormRowLabel>
                <GroupedFormRowTitle className="font-semibold">
                  {d.name}
                </GroupedFormRowTitle>
              </GroupedFormRowLabel>
              <GroupedFormRowControl>
                <span className="rounded-full bg-ui-accent/15 px-2.5 py-0.5 text-ui-small font-semibold text-ui-accent">
                  {idx === 0 ? _("Primary Output") : _("Extended")}
                </span>
              </GroupedFormRowControl>
            </GroupedFormRow>
          ))}

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Add Virtual Cast Monitor")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Button
                size="sm"
                variant="secondary"
                disabled={addingVirtual}
                onClick={() => void handleAddVirtualDisplay()}
              >
                {addingVirtual ? _("Adding…") : _("Add 1080p Virtual")}
              </Button>
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      {/* TEMPORARY: remove with the displayScale setting once Domicile ships displays.setScale. */}
      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("HiDPI (temporary)")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Interface scale")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>
                {_("Workaround until Domicile can scale displays. Takes effect on next login.")}
              </GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Segmented
                value={settings.displayScale}
                onChange={(displayScale) => updateSettings({ displayScale })}
                options={[
                  { id: "1", label: "100%" },
                  { id: "1.5", label: "150%" },
                  { id: "2", label: "200%" },
                ]}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Workspaces")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>
                {_("Dynamic Workspaces")} ({settings.workspaceCount})
              </GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                disabled={settings.workspaceCount <= 1}
                onClick={() =>
                  updateSettings({
                    workspaceCount: Math.max(1, settings.workspaceCount - 1),
                    activeWorkspace: Math.min(
                      settings.activeWorkspace,
                      Math.max(1, settings.workspaceCount - 1)
                    ),
                  })
                }
              >
                -
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={settings.workspaceCount >= 8}
                onClick={() =>
                  updateSettings({
                    workspaceCount: Math.min(8, settings.workspaceCount + 1),
                  })
                }
              >
                +
              </Button>
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>
    </GroupedForm>
      </div>
    </div>
  );
}

