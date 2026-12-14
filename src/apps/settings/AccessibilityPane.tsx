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
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { screenReaderAvailable, setScreenReader } from "@/platform/shared/system-commands";
import { Switch } from "@/ui/components/ui/switch";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";

const LARGE_TEXT = 1.25;

export function AccessibilityPane() {
  const { fontScale, gtkTextScalingFactor, highContrast, moreTransparency, reduceMotion, screenReader } = useDesktopSettings(["fontScale", "gtkTextScalingFactor", "highContrast", "moreTransparency", "reduceMotion", "screenReader"]);
  const piloti = usePiloti();
  const [available, setAvailable] = React.useState(true);
  const [changed, setChanged] = React.useState(false);
  React.useEffect(() => {
    void screenReaderAvailable(piloti).then(setAvailable);
  }, [piloti]);
  const updateSettings = useUpdateSettings();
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
    </GroupedForm>
  );
}
