import * as React from "react";
import { clockNow, clockShift, refreshClocks } from "@/core/system/clock";
import { dateLocale } from "@/core/system/date-locale";
import {
  dateTimeFields,
  describeTimeZone,
  isTimeZone,
  systemTimeArgument,
  type DateTimeState,
} from "@/core/system/time-zones";
import { _ } from "@/core/util/i18n";
import { usePiloti } from "@/platform/shared/piloti";
import {
  readDateTimeState,
  setAutomaticTime,
  setSystemTime,
  setTimeZone,
} from "@/platform/shared/system-commands";
import { Button } from "@/ui/components/ui/button";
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
} from "@/ui/components/ui/grouped-form";
import { Input } from "@/ui/components/ui/input";
import { Switch } from "@/ui/components/ui/switch";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { TimeZoneDialog } from "./TimeZoneDialog";

/** Date, time and time zone of the computer, and how the desktop writes them. */
export function DateTimePane() {
  const piloti = usePiloti();
  const { clock24Hour, clockShowSeconds } = useDesktopSettings(["clock24Hour", "clockShowSeconds"]);
  const updateSettings = useUpdateSettings();
  const [state, setState] = React.useState<DateTimeState | null>(null);
  const [unreadable, setUnreadable] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [choosing, setChoosing] = React.useState(false);

  const refresh = React.useCallback(async () => {
    const next = await readDateTimeState(piloti).catch(() => null);
    setState(next);
    setUnreadable(!next);
  }, [piloti]);
  React.useEffect(() => {
    void refresh();
    // It may have been changed elsewhere meanwhile.
    const onBack = () => void refresh();
    window.addEventListener("focus", onBack);
    return () => window.removeEventListener("focus", onBack);
  }, [refresh]);

  /** Shows the change at once, then what the system says. */
  const apply = async (expected: Partial<DateTimeState>, run: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setState((now) => now && { ...now, ...expected });
    try {
      setError(await run());
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  const zone = state && isTimeZone(state.timeZone) ? describeTimeZone(state.timeZone, dateLocale(), clockNow()) : null;
  const disabled = !state || busy;

  return (
    <GroupedForm>
      {(error || unreadable) && (
        <GroupedFormSection>
          <GroupedFormRowError>
            {unreadable ? _("The date and time settings could not be read.") : _("The change was not made: %s", error ?? "")}
          </GroupedFormRowError>
        </GroupedFormSection>
      )}
      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Automatic Date and Time")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>
                {state && !state.canBeAutomatic
                  ? _("Install systemd-timesyncd to set the time from the network.")
                  : state?.automatic && state.synchronized
                    ? _("Set from the network.")
                    : _("Needs an Internet connection.")}
              </GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              {/* Drawn once the state is known: it would slide from off to on at the start. */}
              {state && (
                <Switch
                  aria-label={_("Automatic Date and Time")}
                  checked={state.automatic}
                  disabled={disabled || !state.canBeAutomatic}
                  onCheckedChange={(on) =>
                    void apply({ automatic: Boolean(on), synchronized: false }, () => setAutomaticTime(piloti, Boolean(on)))
                  }
                />
              )}
            </GroupedFormRowControl>
          </GroupedFormRow>
          {state && !state.automatic && (
            <ManualTime
              key={state.timeZone}
              disabled={busy}
              timeZone={clockShift().timeZone}
              onSet={(when, shown) => void apply({}, () => setSystemTime(piloti, when, shown))}
            />
          )}
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Time Zone")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>
                {zone
                  ? [[zone.city, zone.country].filter(Boolean).join(", "), zone.offset].join(" · ")
                  : (state?.timeZone ?? "…")}
              </GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Button variant="secondary" disabled={disabled} onClick={() => setChoosing(true)}>
                {_("Change…")}
              </Button>
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Use 24-Hour Clock")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                aria-label={_("Use 24-Hour Clock")}
                checked={clock24Hour}
                onCheckedChange={(on) => updateSettings({ clock24Hour: Boolean(on) })}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Show Seconds")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                aria-label={_("Show Seconds")}
                checked={clockShowSeconds}
                onCheckedChange={(on) => {
                  updateSettings({ clockShowSeconds: Boolean(on) });
                  refreshClocks();
                }}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      {choosing && state && (
        <TimeZoneDialog
          current={state.timeZone}
          onClose={() => setChoosing(false)}
          onChoose={(timeZone) => {
            setChoosing(false);
            if (timeZone !== state.timeZone) void apply({ timeZone }, () => setTimeZone(piloti, timeZone));
          }}
        />
      )}
    </GroupedForm>
  );
}

function ManualTime({
  timeZone,
  disabled,
  onSet,
}: {
  timeZone?: string;
  disabled: boolean;
  /** The time asked for and the one shown before, as `2026-12-12 14:05:00`. */
  onSet: (when: string, shown: string) => void;
}) {
  const [fields, setFields] = React.useState(() => dateTimeFields(clockNow(), timeZone));
  const when = systemTimeArgument(fields.date, fields.time);
  const submit = () => {
    const shown = dateTimeFields(clockNow(), timeZone);
    if (when) onSet(when, `${shown.date} ${shown.time}:00`);
  };
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{_("Date and Time")}</GroupedFormRowTitle>
      </GroupedFormRowLabel>
      <GroupedFormRowControl>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Input
            type="date"
            className="w-32"
            aria-label={_("Date")}
            disabled={disabled}
            value={fields.date}
            onChange={(e) => setFields({ ...fields, date: e.target.value })}
          />
          <Input
            type="time"
            className="w-24"
            aria-label={_("Time")}
            disabled={disabled}
            value={fields.time}
            onChange={(e) => setFields({ ...fields, time: e.target.value })}
          />
          <Button type="submit" variant="secondary" disabled={disabled || !when}>
            {_("Set")}
          </Button>
        </form>
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}
