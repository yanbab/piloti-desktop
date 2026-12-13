/** Where a command of the shell's Edit menu goes, from what has the keyboard. */
import { editMenuItems, type EditMenuCommand } from "@/core/menubar/shell-items";

export interface EditTarget {
  /** A native window: it only takes keys. */
  native: boolean;
  /** No window focused: the desktop and its files. */
  desktop: boolean;
  /** One of our app modules: another page, which runs the command itself. */
  module: boolean;
}

export type EditPlan =
  | { kind: "keys"; shortcut: string }
  /** The desktop's own clipboard: its files, not text. */
  | { kind: "desktop-files"; command: "cut" | "copy" | "paste" }
  | { kind: "file-history"; command: "undo" | "redo" }
  | { kind: "select-all" }
  | { kind: "module"; command: Exclude<EditMenuCommand, "selectAll"> }
  | { kind: "page"; command: Exclude<EditMenuCommand, "selectAll"> };

export function planEdit(command: EditMenuCommand, target: EditTarget): EditPlan {
  if (target.native) {
    return { kind: "keys", shortcut: editMenuItems().find((item) => item?.action === command)!.shortcut };
  }
  if (command === "selectAll") return { kind: "select-all" };
  if (target.desktop) {
    return command === "undo" || command === "redo"
      ? { kind: "file-history", command }
      : { kind: "desktop-files", command };
  }
  return { kind: target.module ? "module" : "page", command };
}
