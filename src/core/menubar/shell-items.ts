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

export type WindowMenuAction =
  | "minimize"
  | "maximize"
  | "fullscreen"
  | "tile-left"
  | "tile-right"
  | "always-on-top"
  | "all-workspaces"
  | "close";

/** What the Window menu shows as on or off for the focused window. */
export interface WindowMenuState {
  maximized?: boolean;
  alwaysOnTop?: boolean;
  pinned?: boolean;
}

export interface WindowMenuItem extends ShellMenuItem<WindowMenuAction> {
  /** A toggle: whether it is on (checked at the end of the line, so it has no shortcut). */
  checked?: boolean;
}

/**
 * What the Window menu does to the focused window; `null` is a separator.
 * One list for the menu bar's Window menu, the window's own menu button and
 * its titlebar's right-click menu, so they always match.
 */
export function windowMenuItems(state: WindowMenuState = {}): (WindowMenuItem | null)[] {
  return [
    { action: "minimize", label: _("Minimize"), shortcut: "Alt+M" },
    { action: "maximize", label: state.maximized ? _("Restore") : _("Maximize"), shortcut: "Alt+F" },
    // Being full screen shows by itself: a plain entry, with room for its key.
    { action: "fullscreen", label: _("Fullscreen"), shortcut: "F11" },
    { action: "tile-left", label: _("Left Side"), shortcut: "Meta+Alt+Left" },
    { action: "tile-right", label: _("Right Side"), shortcut: "Meta+Alt+Right" },
    null,
    { action: "always-on-top", label: _("Always on Top"), shortcut: "", checked: Boolean(state.alwaysOnTop) },
    {
      action: "all-workspaces",
      label: _("Always on Visible Workspace"),
      shortcut: "",
      checked: Boolean(state.pinned),
    },
    null,
    { action: "close", label: _("Close"), shortcut: "Alt+W" },
  ];
}
