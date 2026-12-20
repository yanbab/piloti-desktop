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
import { Segmented } from "@/ui/components/ui/segmented";
import { Slider } from "@/ui/components/ui/slider";
import { isCloseOnLeft } from "@/ui/components/ui/window";
import { cn } from "@/core/util/utils";
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { screenReaderAvailable, setScreenReader } from "@/platform/shared/system-commands";
import { Switch } from "@/ui/components/ui/switch";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";

const LARGE_TEXT = 1.25;

export function AccessibilityPane() {
  const { fontScale, gtkTextScalingFactor, highContrast, moreTransparency, reduceMotion, screenReader, ...settings } = useDesktopSettings(["animatedIcons", "animationSpeed", "coloredIcons", "fontScale", "gtkTextScalingFactor", "highContrast", "moreTransparency", "reduceMotion", "screenReader", "showWindowMenu", "windowButtonLayout"]);
  const piloti = usePiloti();
  const [available, setAvailable] = React.useState(true);
  const [changed, setChanged] = React.useState(false);
  React.useEffect(() => {
    void screenReaderAvailable(piloti).then(setAvailable);
  }, [piloti]);
  const updateSettings = useUpdateSettings();
  const layoutRaw = (settings.windowButtonLayout ?? ":close").trim();
  // GNOME writes e.g. "appmenu:close": only Close tells the side.
  const isLeftPlacement = isCloseOnLeft(layoutRaw);
  const hasMinimize = layoutRaw.toLowerCase().includes("minimize");
  const hasMaximize = layoutRaw.toLowerCase().includes("maximize");

  const updateButtonLayout = (next: {
    left?: boolean;
    minimize?: boolean;
    maximize?: boolean;
  }) => {
    const useLeft = next.left ?? isLeftPlacement;
    const min = next.minimize ?? hasMinimize;
    const max = next.maximize ?? hasMaximize;
    const buttons = useLeft
      ? ["close", ...(min ? ["minimize"] : []), ...(max ? ["maximize"] : [])]
      : [...(min ? ["minimize"] : []), ...(max ? ["maximize"] : []), "close"];
    const joined = buttons.join(",");
    updateSettings({
      windowButtonLayout: useLeft ? `${joined}:` : `:${joined}`,
    });
  };

  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Seeing")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Larger text")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>{_("In Piloti and in other apps.")}</GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                aria-label={_("Larger text")}
                checked={fontScale >= LARGE_TEXT && gtkTextScalingFactor >= LARGE_TEXT}
                onCheckedChange={(on) => {
                  const scale = on ? LARGE_TEXT : 1;
                  updateSettings({ fontScale: scale, gtkTextScalingFactor: scale });
                }}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("High Contrast")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                aria-label={_("High Contrast")}
                checked={highContrast}
                onCheckedChange={(on) => updateSettings({ highContrast: Boolean(on) })}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Reduce Transparency")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                aria-label={_("Reduce Transparency")}
                checked={!moreTransparency}
                onCheckedChange={(on) => updateSettings({ moreTransparency: !on })}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Reduce Motion")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>{_("Fewer sliding and zooming effects.")}</GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                aria-label={_("Reduce Motion")}
                checked={reduceMotion}
                onCheckedChange={(on) => updateSettings({ reduceMotion: Boolean(on) })}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Reading aloud")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Screen reader")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>
                {!available
                  ? _("Install Orca and at-spi2-core to use it.")
                  : changed
                    ? _("Log out and back in to finish.")
                    : _("Orca reads the desktop aloud.")}
              </GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                aria-label={_("Screen reader")}
                checked={screenReader}
                disabled={!available && !screenReader}
                onCheckedChange={(on) => {
                  updateSettings({ screenReader: Boolean(on) });
                  void setScreenReader(piloti, Boolean(on));
                  setChanged(true);
                }}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Window Controls")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Minimize Button")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={hasMinimize}
                onCheckedChange={(checked) =>
                  updateButtonLayout({ minimize: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Maximize Button")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={hasMaximize}
                onCheckedChange={(checked) =>
                  updateButtonLayout({ maximize: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Window Menu")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.showWindowMenu}
                onCheckedChange={(checked) =>
                  updateSettings({ showWindowMenu: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Button Placement")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Segmented
                value={isLeftPlacement ? "left" : "right"}
                onChange={(side) => updateButtonLayout({ left: side === "left" })}
                options={[
                  { id: "left", label: _("Left") },
                  { id: "right", label: _("Right") },
                ]}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Effects")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Animated Icons")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.animatedIcons}
                onCheckedChange={(checked) => updateSettings({ animatedIcons: Boolean(checked) })}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Colored Icons")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.coloredIcons}
                onCheckedChange={(checked) => updateSettings({ coloredIcons: Boolean(checked) })}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <AnimationSpeedRow
            speed={settings.animationSpeed}
            disabled={settings.reduceMotion}
          />
        </GroupedFormGroup>
      </GroupedFormSection>
    </GroupedForm>
  );
}

/** Slow to fast; the middle is normal speed. */
const ANIMATION_SPEEDS: readonly number[] = [0.5, 0.75, 1, 1.5, 2];

function AnimationSpeedRow({ speed, disabled }: { speed: number; disabled: boolean }) {
  const updateSettings = useUpdateSettings();
  const distance = (index: number) => Math.abs((ANIMATION_SPEEDS[index] ?? 1) - speed);
  const nearest = ANIMATION_SPEEDS.reduce<number>(
    (best, _value, index) => (distance(index) < distance(best) ? index : best),
    2,
  );
  const [dragged, setDragged] = React.useState<number>();
  const index = dragged ?? nearest;
  const first = (value: number | readonly number[]) => (typeof value === "number" ? value : (value[0] ?? 0));
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle className={cn(disabled && "opacity-45")}>
          {_("Animation Speed")}
        </GroupedFormRowTitle>
      </GroupedFormRowLabel>
      <GroupedFormRowControl className="gap-2">
        <GroupedFormRowDescription>{_("Slow")}</GroupedFormRowDescription>
        <div className="w-32">
          <Slider
            aria-label={_("Animation Speed")}
            disabled={disabled}
            min={0}
            max={ANIMATION_SPEEDS.length - 1}
            step={1}
            value={[index]}
            onValueChange={(value) => setDragged(first(value))}
            onValueCommitted={(value) => {
              setDragged(undefined);
              updateSettings({ animationSpeed: ANIMATION_SPEEDS[first(value)] ?? 1 });
            }}
          />
        </div>
        <GroupedFormRowDescription>{_("Fast")}</GroupedFormRowDescription>
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}
