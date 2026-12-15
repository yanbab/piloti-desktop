import type { Operation } from "@/core/packages/operations";
import { _ } from "@/core/util/i18n";

/** "Installing…", on the buttons and in the footer. */
export function activityLabel({ status, action }: Pick<Operation, "status" | "action">): string {
  if (status === "queued") return _("Waiting…");
  switch (action.kind) {
    case "remove":
      return _("Removing…");
    case "update-all":
      return action.offline ? _("Downloading…") : _("Updating…");
    case "update":
      return _("Updating…");
    case "cancel-offline":
      return _("Canceling…");
    case "refresh":
      return _("Refreshing…");
    case "repair":
      return _("Repairing…");
    default:
      return _("Installing…");
  }
}
