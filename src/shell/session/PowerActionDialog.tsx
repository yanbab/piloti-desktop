import * as React from "react";
import { usePortalRequests } from "@domicile-desktop/react/portals";
import { PortalKind, type PortalRequest } from "@domicile-desktop/sdk/portal";
import { AlertTriangleIcon } from "@/ui/components/ui/symbols";
import { Button } from "@/ui/components/ui/button";
import { Checkbox } from "@/ui/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/ui/components/ui/dialog";
import {
  useSystemBackends,
  useDesktopSettings,
  useUpdateSettings,
} from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";

// One array while there is nothing, so memos and effects keep still.
const NO_REQUESTS: NonNullable<ReturnType<typeof usePortalRequests>> = [];

const AUTO_CONFIRM_SECONDS = 60;

/**
 * Menu-styled centered confirmation dialog for Log Out, Restart, and Turn Off
 * built from standard Dialog, Switch, and Button primitives.
 */
export function PowerActionDialog() {
  const portalRequests = usePortalRequests() ?? NO_REQUESTS;
  const inhibitors = React.useMemo(
    () =>
      portalRequests.filter(
        (r): r is Extract<PortalRequest, { kind: PortalKind.Inhibit }> =>
          r.kind === PortalKind.Inhibit
      ),
    [portalRequests]
  );
  const settings = useDesktopSettings(["restoreWindowsOnLogin"]);
  const updateSettings = useUpdateSettings();
  const { pendingPowerAction, cancelPowerAction, confirmPowerAction } =
    useSystemBackends();

  const lastPowerActionRef = React.useRef<
    "logout" | "suspend" | "restart" | "poweroff"
  >("logout");
  if (pendingPowerAction !== null) {
    lastPowerActionRef.current = pendingPowerAction;
  }
  const activePowerAction = pendingPowerAction ?? lastPowerActionRef.current;

  const hasInhibitors = inhibitors.length > 0;
  const [secondsLeft, setSecondsLeft] = React.useState(AUTO_CONFIRM_SECONDS);
  const restoreRef = React.useRef(settings.restoreWindowsOnLogin);
  restoreRef.current = settings.restoreWindowsOnLogin;

  React.useEffect(() => {
    if (pendingPowerAction === null || hasInhibitors) {
      setSecondsLeft(AUTO_CONFIRM_SECONDS);
      return;
    }
    setSecondsLeft(AUTO_CONFIRM_SECONDS);

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void confirmPowerAction(restoreRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [confirmPowerAction, hasInhibitors, pendingPowerAction]);

  const title =
    activePowerAction === "logout"
      ? _("Log Out")
      : activePowerAction === "suspend"
        ? _("Suspend")
        : activePowerAction === "restart"
          ? _("Restart")
          : _("Turn Off");

  const unit = secondsLeft === 1 ? _("second") : _("seconds");
  const description = hasInhibitors
    ? _("Automatic action is paused while applications inhibit it.")
    : activePowerAction === "logout"
      ? _("The session will log out automatically in %d %s.", secondsLeft, unit)
      : activePowerAction === "suspend"
        ? _("This computer will suspend automatically in %d %s.", secondsLeft, unit)
        : activePowerAction === "restart"
          ? _("This computer will restart automatically in %d %s.", secondsLeft, unit)
          : _("This computer will turn off automatically in %d %s.", secondsLeft, unit);

  return (
    <Dialog
      open={pendingPowerAction !== null}
      onOpenChange={(open) => {
        if (!open) cancelPowerAction();
      }}
    >
      <DialogContent
        variant="menu"
        showCloseButton={false}
        className="w-[312px] max-w-[calc(100vw-2rem)] p-4 text-center"
      >
        <DialogHeader className="items-center gap-1.5 px-2 pt-1 pb-2 text-center">
          <DialogTitle className="text-ui-title font-bold tracking-tight">
            {title}
          </DialogTitle>
          <DialogDescription className="text-ui-body leading-snug tabular-nums">
            {description}
          </DialogDescription>
        </DialogHeader>

        {inhibitors.length > 0 && (
          <div className="mb-2 rounded-ui-control border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-left text-ui-small text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangleIcon className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{_("Blocked by running applications:")}</span>
            </div>
            <ul className="mt-1 space-y-0.5 pl-5 text-ui-small opacity-90">
              {inhibitors.map((inh) => (
                <li key={inh.id} className="list-disc">
                  <span className="font-medium">{inh.appId || _("Application")}</span>
                  {inh.body.reason ? ` — ${inh.body.reason}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}

        {activePowerAction !== "suspend" && (
          <label className="flex cursor-default items-center justify-center gap-2.5 rounded-ui-control px-2.5 py-2.5 select-none">
            <Checkbox
              aria-label={_("Restore open windows")}
              checked={settings.restoreWindowsOnLogin}
              onCheckedChange={(checked) =>
                updateSettings({ restoreWindowsOnLogin: Boolean(checked) })
              }
            />
            <span className="text-ui-body font-normal text-ui-label">
              {_("Restore open windows")}
            </span>
          </label>
        )}

        <DialogFooter className="grid grid-cols-2 gap-2 pt-2 sm:justify-stretch">
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={() => cancelPowerAction()}
          >
            {_("Cancel")}
          </Button>
          <Button
            type="button"
            variant={
              activePowerAction === "poweroff" ? "destructive" : "default"
            }
            autoFocus
            className="w-full"
            onClick={() =>
              void confirmPowerAction(settings.restoreWindowsOnLogin)
            }
          >
            {title}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
