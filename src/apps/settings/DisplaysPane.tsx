import * as React from "react";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { useDisplays } from "@domicile-desktop/react/displays";
import { usePiloti } from "@/platform/shared/piloti";
import { Button } from "@/ui/components/ui/button";
import {
  GroupedForm,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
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
import {
  DISPLAY_SCALE_OPTIONS,
  readDisplayScalesFromDomicileConfig,
  writeDisplayScaleToDomicileConfig,
} from "@/core/config/display-scale";
import {
  DEFAULT_COMPOSITOR_CONFIG,
  USER_COMPOSITOR_CONFIG,
} from "@/core/keyboard/keymaps";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/components/ui/select";
import { _ } from "@/core/util/i18n";

/** What the header and list show for one screen. */
interface ScreenEntry {
  name: string;
  resolution: string;
  scale: number;
  kind: "laptop" | "monitor";
}

/** The web demo adds a pretend external screen, to show a two-screen setup. */
const DEMO_EXTERNAL_SCREEN: ScreenEntry = {
  name: "Studio Display",
  resolution: "2560 × 1440",
  scale: 2,
  kind: "monitor",
};

export function DisplaysPane() {
  const piloti = usePiloti();
  const displays = useDisplays() ?? [];
  const settings = useDesktopSettings(["activeWorkspace", "workspaceCount"]);
  const updateSettings = useUpdateSettings();
  const { systemServices } = useCapabilities();
  const { pushNotification } = useSystemBackends();
  const [addingVirtual, setAddingVirtual] = React.useState(false);
  const [savedScales, setSavedScales] = React.useState<Record<string, number>>({});
  const [savingScaleFor, setSavingScaleFor] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!systemServices) return;
    let alive = true;
    void piloti.vfs
      .readText(USER_COMPOSITOR_CONFIG)
      .then((text) => {
        if (alive && text !== null) setSavedScales(readDisplayScalesFromDomicileConfig(text));
      })
      .catch(() => {
        // User may not have a custom domicile.json yet; fall back to live display scale.
      });
    return () => {
      alive = false;
    };
  }, [piloti, systemServices]);

  const screens: ScreenEntry[] = [
    ...displays.map((d, idx) => ({
      name: d.name,
      resolution: `${d.modeWidth || d.width} × ${d.modeHeight || d.height}`,
      scale: savedScales[d.name] ?? d.scale ?? 1,
      kind: (idx === 0 ? "laptop" : "monitor") as ScreenEntry["kind"],
    })),
    ...(systemServices
      ? []
      : [
          {
            ...DEMO_EXTERNAL_SCREEN,
            scale: savedScales[DEMO_EXTERNAL_SCREEN.name] ?? DEMO_EXTERNAL_SCREEN.scale,
          },
        ]),
  ];

  const handleScaleChange = async (displayName: string, nextScale: number) => {
    setSavedScales((prev) => ({ ...prev, [displayName]: nextScale }));
    if (!systemServices) {
      pushNotification({
        appName: _("Displays"),
        summary: `${displayName} · ${Math.round(nextScale * 100)}%`,
        body: _("Demo preview: on Domicile Linux this updates ~/.config/piloti/domicile.json."),
      });
      return;
    }

    setSavingScaleFor(displayName);
    try {
      const existing =
        (await piloti.vfs.readText(USER_COMPOSITOR_CONFIG).catch(() => null)) ??
        (await piloti.vfs.readText(DEFAULT_COMPOSITOR_CONFIG).catch(() => null)) ??
        "{}\n";
      const nextText = writeDisplayScaleToDomicileConfig(existing, displayName, nextScale);
      await piloti.vfs.write(USER_COMPOSITOR_CONFIG, nextText);
    } catch {
      pushNotification({
        appName: _("Displays"),
        summary: _("Display Scale"),
        body: _("Could not read or write ~/.config/piloti/domicile.json."),
      });
    } finally {
      setSavingScaleFor(null);
    }
  };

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
              <GroupedFormRowControl className="flex items-center gap-2">
                <Select
                  value={String(d.scale)}
                  items={DISPLAY_SCALE_OPTIONS.map((opt) => ({
                    value: String(opt.value),
                    label: _(opt.label),
                  }))}
                  disabled={savingScaleFor === d.name}
                  onValueChange={(val) => {
                    const num = Number(val);
                    if (Number.isFinite(num) && num > 0 && num !== d.scale) {
                      void handleScaleChange(d.name, num);
                    }
                  }}
                >
                  <SelectTrigger variant="borderless" aria-label={`${_("Scale")} (${d.name})`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DISPLAY_SCALE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={String(opt.value)}>
                        {_(opt.label)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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

