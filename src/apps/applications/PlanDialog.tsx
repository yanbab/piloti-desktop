/** What an action will change, before it runs: shown, warned about, or refused. */
import * as React from "react";
import type { PackageAction, PackageChange, PackagePlan, PackageSource } from "@/core/ports/package-source";
import { _ } from "@/core/util/i18n";
import { Checkbox } from "@/ui/components/ui/checkbox";
import { ConfirmDialog } from "@/ui/components/ui/confirm-dialog";

export interface PlanRequest {
  source: PackageSource;
  action: PackageAction;
  title: string;
  /** `null` while it is being worked out. */
  plan: PackagePlan | null;
}

const GROUPS: { change: PackageChange["change"]; label: string }[] = [
  { change: "remove", label: "Will be removed" },
  { change: "install", label: "Will be installed" },
  { change: "upgrade", label: "Will be updated" },
];

const versions = ({ from, to }: PackageChange) => (from && to ? `${from} → ${to}` : (to ?? from));

function heading({ action, title }: PlanRequest): string {
  switch (action.kind) {
    case "remove":
      return _("Uninstall %s?", title);
    case "update":
      return _("Update %s?", title);
    case "update-all":
      return action.offline ? _("Update the system at the next restart?") : _("Update the system?");
    default:
      return _("Install %s?", title);
  }
}

function confirmLabel(action: PackageAction): string {
  if (action.kind === "remove") return _("Uninstall");
  if (action.kind === "update-all" && action.offline) return _("Download");
  return action.kind === "update" || action.kind === "update-all" ? _("Update") : _("Install");
}

function description({ action, plan, source }: PlanRequest): string {
  if (!plan) return _("Working out what will change…");
  if (plan.error) return plan.error;
  if (plan.essential.length > 0) {
    return _("This cannot be done: the system needs %s to work.", plan.essential.join(", "));
  }
  if (action.kind === "remove" && plan.changes.length <= 1) {
    return source.can.libraries
      ? _("This package will be removed from your computer.")
      : _("This application will be removed from your computer.");
  }
  // A catalog install whose plan lists nothing is not "nothing to change": the plan is a
  // preview, and the install itself fetches whatever is missing.
  if (source.catalog && action.kind === "install") {
    return plan.changes.length > 0
      ? _("This application requires additional platform runtimes to be downloaded.")
      : _("This application will be installed.");
  }
  if (plan.changes.length === 0) return action.kind === "install-file" ? _("This file will be installed.") : _("Nothing to change.");
  if (action.kind === "update-all" && action.offline) {
    return plan.downloadSize
      ? _("%s will be downloaded now, and installed when the computer restarts.", plan.downloadSize)
      : _("The updates will be installed when the computer restarts.");
  }
  return plan.downloadSize
    ? _("%s will be downloaded.", plan.downloadSize)
    : _("This is everything that will change.");
}

export function PlanDialog({
  request,
  deleteData,
  onConfirm,
  onCancel,
}: {
  request: PlanRequest;
  /** Whether the "remove its data too" box starts checked. */
  deleteData: boolean;
  onConfirm: (deleteData: boolean) => void;
  onCancel: () => void;
}) {
  const { source, action, plan } = request;
  const [alsoData, setAlsoData] = React.useState(deleteData);
  const removing = action.kind === "remove";
  const catalogInstall = source.catalog && action.kind === "install";
  const nothing = Boolean(plan && plan.changes.length === 0 && action.kind !== "install-file" && !removing && !catalogInstall);
  const refused = Boolean(plan?.error || plan?.essential.length || nothing);
  // A removal of the one thing named needs no list.
  const showList = plan && !refused && plan.changes.length > (removing ? 1 : 0);
  return (
    <ConfirmDialog
      destructive={removing}
      title={heading(request)}
      description={description(request)}
      confirmLabel={confirmLabel(action)}
      confirmDisabled={!plan || refused}
      cancelLabel={refused ? _("Close") : undefined}
      onConfirm={() => onConfirm(alsoData)}
      onCancel={onCancel}
    >
      {plan && !refused && plan.desktop.length > 0 && (
        <p role="alert" className="piloti-apps-plan-warning">
          {_("Warning: this removes the desktop itself (%s). You will not be able to open this session again.", plan.desktop.join(", "))}
        </p>
      )}
      {showList && (
        <div className="piloti-apps-runtime-list" tabIndex={0}>
          {GROUPS.map(({ change, label }) => {
            const changes = plan.changes.filter((c) => c.change === change);
            if (changes.length === 0) return null;
            return (
              <React.Fragment key={change}>
                {!source.catalog && (
                  <div className="piloti-apps-plan-group" data-change={change}>
                    {_(label)} ({changes.length})
                  </div>
                )}
                {changes.map((c) => (
                  <div key={c.name} className="piloti-apps-plan-row">
                    <span className="piloti-apps-runtime-ref">{c.name}</span>
                    <span className="piloti-apps-runtime-size" title={versions(c)}>
                      {c.size ?? versions(c)}
                    </span>
                  </div>
                ))}
              </React.Fragment>
            );
          })}
        </div>
      )}
      {removing && source.can.deleteData && !refused && (
        <label className="piloti-apps-dialog-check">
          <Checkbox checked={alsoData} onCheckedChange={(checked) => setAlsoData(Boolean(checked))} />
          <span>{_(source.can.deleteData)}</span>
        </label>
      )}
    </ConfirmDialog>
  );
}
