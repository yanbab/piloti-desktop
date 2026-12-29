import * as React from "react";
import { formatBytes } from "@/core/packages/apt-parse";
import { dateLocale } from "@/core/system/date-locale";
import type { ProtectionStatus, RestorePoint } from "@/core/versions/restore-points";
import { _ } from "@/core/util/i18n";
import { usePiloti } from "@/platform/shared/piloti";
import {
  createRestorePoint,
  readProtectionStatus,
  readRestorePoints,
  restoreSystemState,
  runPowerAction,
} from "@/platform/shared/system-commands";
import { Button } from "@/ui/components/ui/button";
import {
  GroupedForm,
  GroupedFormGroup,
  GroupedFormLoading,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowError,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";

const when = (ms: number) =>
  new Intl.DateTimeFormat(dateLocale(), { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));

const describe = (point: RestorePoint) =>
  point.kind === "pre-update"
    ? point.status === "ok"
      ? _("Before an update")
      : _("Before an update that did not finish")
    : point.kind === "pre-rollback"
      ? _("Before a return to an earlier state")
      : _("Saved by hand");

/** System restore points (Btrfs snapshots): save one, or go back to one at the next start. */
export function ProtectionPane() {
  const piloti = usePiloti();
  const [status, setStatus] = React.useState<ProtectionStatus | null>(null);
  const [points, setPoints] = React.useState<RestorePoint[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [restored, setRestored] = React.useState<number | null>(null);

  const refresh = React.useCallback(async () => {
    const [next, list] = await Promise.all([readProtectionStatus(piloti), readRestorePoints(piloti)]);
    setStatus(next);
    setPoints(list);
  }, [piloti]);
  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const run = async (action: () => Promise<boolean>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      if (await action()) after?.();
      else setError(_("The change was not made."));
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  if (!status) return <GroupedForm><GroupedFormLoading>{_("Loading…")}</GroupedFormLoading></GroupedForm>;
  if (!status.enabled) {
    return (
      <GroupedForm>
        <GroupedFormSection>
          <GroupedFormGroup>
            <GroupedFormRow>
              <GroupedFormRowLabel>
                <GroupedFormRowTitle>{_("Not available on this system")}</GroupedFormRowTitle>
                <GroupedFormRowDescription>
                  {_("Restore points need Piloti installed on its own disk. The live session and the web demo have none.")}
                </GroupedFormRowDescription>
              </GroupedFormRowLabel>
            </GroupedFormRow>
          </GroupedFormGroup>
        </GroupedFormSection>
      </GroupedForm>
    );
  }

  return (
    <GroupedForm>
      {error && (
        <GroupedFormSection>
          <GroupedFormRowError>{error}</GroupedFormRowError>
        </GroupedFormSection>
      )}
      {restored !== null && (
        <GroupedFormSection>
          <GroupedFormGroup>
            <GroupedFormRow>
              <GroupedFormRowLabel>
                <GroupedFormRowTitle>{_("The earlier state starts at the next restart")}</GroupedFormRowTitle>
                <GroupedFormRowDescription>{_("Your documents are not changed.")}</GroupedFormRowDescription>
              </GroupedFormRowLabel>
              <GroupedFormRowControl>
                <Button type="button" onClick={() => void runPowerAction(piloti, "restart")}>
                  {_("Restart Now")}
                </Button>
              </GroupedFormRowControl>
            </GroupedFormRow>
          </GroupedFormGroup>
        </GroupedFormSection>
      )}
      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Restore Points")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>
                {_("Piloti saves the system before each update. If an update goes wrong, go back to one of these, even when the computer no longer starts: hold Shift at startup and choose “Previous states”.")}
              </GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => void run(() => createRestorePoint(piloti))}>
                {_("Save a Restore Point")}
              </Button>
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>
      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Saved States")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {points.length === 0 && (
            <GroupedFormRow>
              <GroupedFormRowLabel>
                <GroupedFormRowDescription>{_("None yet. One is saved before the next update.")}</GroupedFormRowDescription>
              </GroupedFormRowLabel>
            </GroupedFormRow>
          )}
          {points.map((point) => (
            <GroupedFormRow key={point.id}>
              <GroupedFormRowLabel>
                <GroupedFormRowTitle>{when(point.timeMs)}</GroupedFormRowTitle>
                <GroupedFormRowDescription>{describe(point)}</GroupedFormRowDescription>
              </GroupedFormRowLabel>
              <GroupedFormRowControl>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void run(() => restoreSystemState(piloti, point.id), () => setRestored(point.id))}
                >
                  {_("Go Back to This State")}
                </Button>
              </GroupedFormRowControl>
            </GroupedFormRow>
          ))}
        </GroupedFormGroup>
      </GroupedFormSection>
      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Free Space")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>
                {_("%s free of %s. Old restore points and versions go first when space runs low.", formatBytes(status.availBytes), formatBytes(status.sizeBytes))}
              </GroupedFormRowDescription>
            </GroupedFormRowLabel>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>
    </GroupedForm>
  );
}
