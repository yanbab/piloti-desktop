/**
 * The entries of the shell's own Edit and Window menus, shared by these menus
 * and the search in Help.
 */
import { genericEditItems } from "@/core/windows/shortcut-menus";
import { _ } from "@/core/util/i18n";

export type EditMenuCommand = "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll";

export interface ShellMenuItem<Action extends string> {
  action: Action;
  label: string;
  shortcut: string;
}

/** In the order of `genericEditItems`. */
const EDIT_COMMANDS: readonly (EditMenuCommand | null)[] = [
  "undo",
  "redo",
  null,
  "cut",
  "copy",
  "paste",
  null,
  "selectAll",
];

/** The Edit menu; `null` is a separator. */
export function editMenuItems(): (ShellMenuItem<EditMenuCommand> | null)[] {
  return genericEditItems().map((item, i) => {
    const action = EDIT_COMMANDS[i];
    return item && action ? { action, label: item[0], shortcut: item[1] } : null;
  });
}

export type WindowMenuAction = "minimize" | "maximize" | "tile-left" | "tile-right" | "close";

/** What the Window menu does to the focused window; Close has its own group there. */
export function windowMenuItems(maximized: boolean | undefined): ShellMenuItem<WindowMenuAction>[] {
  return [
    { action: "minimize", label: _("Minimize"), shortcut: "Alt+M" },
    { action: "maximize", label: maximized ? _("Restore") : _("Maximize"), shortcut: "Alt+F" },
    { action: "tile-left", label: _("Left Side"), shortcut: "Meta+Alt+Left" },
    { action: "tile-right", label: _("Right Side"), shortcut: "Meta+Alt+Right" },
    { action: "close", label: _("Close"), shortcut: "Alt+W" },
  ];
}
