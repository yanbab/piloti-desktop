import * as React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/ui/components/ui/dropdown-menu";
import {
  installSuperClipboardKeys,
  isTextField,
  runEditCommand,
  trackEditTarget,
  type EditCommand,
} from "@/ui/edit/edit-commands";
import { _ } from "@/core/util/i18n";

interface Menu {
  x: number;
  y: number;
  /** The text field or editor clicked; none for text that is only selected. */
  field: HTMLElement | null;
  selected: boolean;
}

/** Long enough for the menu to give the focus back before the command runs. */
const AFTER_CLOSE_MS = 80;

/**
 * Cut, copy and paste for one page: the right-click menu of text fields,
 * editors and selected text (the compositor draws none), and Super+C/X/V.
 * Terminals have their own menu.
 */
export function TextEditHost() {
  const [menu, setMenu] = React.useState<Menu | null>(null);

  React.useEffect(() => {
    const stopTracking = trackEditTarget();
    const stopKeys = installSuperClipboardKeys();
    const onContextMenu = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target || target.closest(".xterm")) return;
      const closest = target.closest<HTMLElement>("input, textarea, [contenteditable]");
      const field = closest && isTextField(closest) ? closest : null;
      const selection = window.getSelection();
      const selected = Boolean(selection?.toString()) && Boolean(selection?.containsNode(target, true));
      if (!field && !selected) return;
      // Before the window and desktop menus the field sits inside.
      e.preventDefault();
      e.stopPropagation();
      field?.focus({ preventScroll: true });
      setMenu({ x: e.clientX, y: e.clientY, field, selected });
    };
    document.addEventListener("contextmenu", onContextMenu, true);
    return () => {
      stopTracking();
      stopKeys();
      document.removeEventListener("contextmenu", onContextMenu, true);
    };
  }, []);

  if (!menu) return null;

  const run = (command: EditCommand | "selectAll") => {
    const { field } = menu;
    setMenu(null);
    window.setTimeout(() => {
      if (command !== "selectAll") {
        void runEditCommand(command);
        return;
      }
      field?.focus({ preventScroll: true });
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.select();
      else document.execCommand("selectAll");
    }, AFTER_CLOSE_MS);
  };

  const item = (command: EditCommand | "selectAll", label: string, shortcut: string) => (
    <DropdownMenuItem onClick={() => run(command)}>
      {label}
      <DropdownMenuShortcut>{shortcut}</DropdownMenuShortcut>
    </DropdownMenuItem>
  );

  return (
    <DropdownMenu open onOpenChange={(open) => !open && setMenu(null)}>
      <DropdownMenuContent
        align="start"
        side="bottom"
        sideOffset={0}
        anchor={{ getBoundingClientRect: () => DOMRect.fromRect({ x: menu.x, y: menu.y, width: 0, height: 0 }) }}
        className="min-w-44"
      >
        {menu.field ? (
          <>
            {item("cut", _("Cut"), "Ctrl+X")}
            {item("copy", _("Copy"), "Ctrl+C")}
            {item("paste", _("Paste"), "Ctrl+V")}
            <DropdownMenuSeparator />
            {item("selectAll", _("Select All"), "Ctrl+A")}
          </>
        ) : (
          item("copy", _("Copy"), "Ctrl+C")
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
