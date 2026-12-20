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
import { Segmented } from "@/ui/components/ui/segmented";
import { Slider } from "@/ui/components/ui/slider";
import { Switch } from "@/ui/components/ui/switch";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

export function DockPane() {
  const settings = useDesktopSettings(["desktopIconAlign", "desktopIconsEnabled", "dockAutoHide", "dockMagnification", "dockMagnificationSize", "dockPosition", "dockSize", "dockTooltips", "fileActivationMode"]);
  const updateSettings = useUpdateSettings();
  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Position")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <div className="flex items-center gap-0.5 rounded-ui-control bg-black/6 p-0.5 dark:bg-white/8">
                {(
                  [
                    { id: "left", label: _("Left") },
                    { id: "bottom", label: _("Bottom") },
                    { id: "right", label: _("Right") },
                  ] as const
                ).map((pos) => {
                  const active = settings.dockPosition === pos.id;
                  return (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => updateSettings({ dockPosition: pos.id })}
                      className={cn(
                        "rounded-ui-control px-2.5 py-1 text-ui-body capitalize",
                        active
                          ? "bg-ui-sidebar-selection font-medium text-ui-label"
                          : "text-ui-label-secondary active:bg-black/10 dark:active:bg-white/12"
                      )}
                    >
                      {pos.label}
                    </button>
                  );
                })}
              </div>
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Size")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl className="w-44">
              <Slider
                min={24}
                max={96}
                value={[Math.max(24, Math.min(96, settings.dockSize))]}
                onValueChange={(val) => {
                  const next = Array.isArray(val) ? val[0] : val;
                  if (typeof next === "number")
                    updateSettings({ dockSize: Math.min(96, Math.max(24, next)) });
                }}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Hide")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.dockAutoHide}
                onCheckedChange={(checked) =>
                  updateSettings({ dockAutoHide: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Zoom")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.dockMagnification}
                onCheckedChange={(checked) =>
                  updateSettings({ dockMagnification: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle
                className={cn(!settings.dockMagnification && "opacity-45")}
              >
                {_("Zoom Size")}
              </GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl className="w-44">
              <Slider
                disabled={!settings.dockMagnification}
                min={56}
                max={96}
                value={[settings.dockMagnificationSize]}
                onValueChange={(val) => {
                  const next = Array.isArray(val) ? val[0] : val;
                  if (typeof next === "number") {
                    updateSettings({ dockMagnificationSize: next });
                  }
                }}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Show tooltips")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.dockTooltips}
                onCheckedChange={(checked) => updateSettings({ dockTooltips: Boolean(checked) })}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Desktop")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Show Desktop Icons")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.desktopIconsEnabled}
                onCheckedChange={(checked) =>
                  updateSettings({ desktopIconsEnabled: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Icon Alignment")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Segmented
                value={settings.desktopIconAlign ?? "left"}
                onChange={(desktopIconAlign) =>
                  updateSettings({ desktopIconAlign, desktopIconPositions: {} })
                }
                options={[
                  { id: "left", label: _("Left") },
                  { id: "right", label: _("Right") },
                ]}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Open Files & Folders")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Segmented
                value={settings.fileActivationMode}
                onChange={(fileActivationMode) => updateSettings({ fileActivationMode })}
                options={[
                  { id: "single", label: _("Single Click") },
                  { id: "double", label: _("Double Click") },
                ]}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>
    </GroupedForm>
  );
}

