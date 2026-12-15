/** Asks before Force Quit from a shortcut or menu (the Dock's own item acts at once). */
import * as React from "react";
import { createPortal } from "react-dom";
import { _ } from "@/core/util/i18n";
import { onShellEvent } from "@/core/windows/shell-events";
import { ConfirmDialog } from "@/ui/components/ui/confirm-dialog";
import { useWindowActions } from "@/ui/context/DesktopStateContext";

export function ForceQuitConfirm() {
  const { forceQuitApp } = useWindowActions();
  const [target, setTarget] = React.useState<{ appId: string; name: string } | null>(null);
  React.useEffect(() => onShellEvent("piloti:confirm-force-quit", (detail) => detail && setTarget(detail)), []);
  if (!target || typeof document === "undefined") return null;
  return createPortal(
    <ConfirmDialog
      fixed
      destructive
      title={_("Force Quit %s?", _(target.name))}
      description={_("Unsaved changes in its windows will be lost.")}
      confirmLabel={_("Force Quit")}
      onConfirm={() => {
        forceQuitApp(target.appId);
        setTarget(null);
      }}
      onCancel={() => setTarget(null)}
    />,
    document.body,
  );
}
