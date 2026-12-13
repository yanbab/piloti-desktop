import * as React from "react";
import { resolveAppModuleByUrl } from "@/core/data/app-modules";
import { planEdit } from "@/core/menubar/edit-plan";
import type { EditMenuCommand } from "@/core/menubar/shell-items";
import { emitShellEvent, onShellEvent } from "@/core/windows/shell-events";
import { redoFileOperation, undoFileOperation } from "@/platform/shared/fs-undo";
import { useWindowActions } from "@/ui/context/DesktopStateContext";
import { runEditCommand } from "@/ui/edit/edit-commands";
import type { AppMenus } from "./use-app-menus";

interface EditTargetWindow {
  /** No window focused. */
  desktop: boolean;
  windowId: string | null | undefined;
  browserUrl: string | undefined;
}

/** Runs a command of the shell's Edit menu where it belongs (`planEdit`). */
export function useEditCommand(
  { desktop, windowId, browserUrl }: EditTargetWindow,
  { nativeAppId, typeShortcut }: Pick<AppMenus, "nativeAppId" | "typeShortcut">,
): (command: EditMenuCommand) => void {
  const { handleMenuAction } = useWindowActions();
  const module = Boolean(resolveAppModuleByUrl(browserUrl));

  const editCommand = React.useCallback(
    (command: EditMenuCommand) => {
      const plan = planEdit(command, { native: Boolean(nativeAppId), desktop, module });
      switch (plan.kind) {
        case "keys":
          return typeShortcut(plan.shortcut);
        case "desktop-files":
          emitShellEvent(`piloti:desktop-${plan.command}`);
          return;
        case "file-history":
          void (plan.command === "undo" ? undoFileOperation() : redoFileOperation());
          return;
        case "select-all":
          return handleMenuAction("edit:select-all");
        // The others wait until the menu has closed and given the keyboard back.
        case "module":
          window.setTimeout(() => {
            // The keys it types go where the shell's focus is: its view, not the menu bar.
            document.querySelector<HTMLElement>(`webview[data-module-view="${windowId}"]`)?.focus();
            handleMenuAction(`edit:${plan.command}`);
          }, 100);
          return;
        case "page":
          window.setTimeout(() => void runEditCommand(plan.command), 100);
      }
    },
    [nativeAppId, typeShortcut, handleMenuAction, module, windowId, desktop],
  );

  // The clipboard history pastes what was chosen; the bare desktop takes files, not text.
  React.useEffect(
    () => onShellEvent("piloti:paste-into-window", () => void (desktop || editCommand("paste"))),
    [desktop, editCommand],
  );

  return editCommand;
}
