/** The entries of a menu an app exports, as menu bar items. */
import * as React from "react";
import {
  MenubarCheckboxItem,
  MenubarItem,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
} from "@/ui/components/ui/menubar";
import { type RemoteMenuEntry } from "@/core/xdg/xdg-app-menu";
import { MenuShortcutLabel } from "@/ui/components/elements/AppMenuItems";

export function renderRemoteMenuItems(
  entries: readonly RemoteMenuEntry[],
  computerModel: "mac" | "pc",
): React.ReactNode {
  const hasCheckable = entries.some(
    (e) => e.kind !== "separator" && (e.checked !== undefined || e.toggleKind !== undefined),
  );
  return entries.map((entry) => {
    if (entry.kind === "separator") {
      return <MenubarSeparator key={entry.id} />;
    }

    if (entry.submenu && entry.submenu.length > 0) {
      return (
        <MenubarSub key={entry.id}>
          <MenubarSubTrigger disabled={!entry.enabled} className={hasCheckable ? "pl-8" : undefined}>
            {entry.label}
          </MenubarSubTrigger>
          <MenubarSubContent className="max-h-(--available-height) overflow-y-auto">
            {renderRemoteMenuItems(entry.submenu, computerModel)}
          </MenubarSubContent>
        </MenubarSub>
      );
    }

    if (entry.toggleKind === "radio") {
      return (
        <MenubarRadioGroup key={entry.id} value={entry.checked ? entry.id : ""}>
          <MenubarRadioItem
            value={entry.id}
            disabled={!entry.enabled}
            onClick={() => void entry.activate?.()}
          >
            {entry.label}
            {entry.shortcut && (
              <MenuShortcutLabel shortcut={entry.shortcut} model={computerModel} />
            )}
          </MenubarRadioItem>
        </MenubarRadioGroup>
      );
    }

    if (entry.checked !== undefined) {
      return (
        <MenubarCheckboxItem
          key={entry.id}
          disabled={!entry.enabled}
          checked={entry.checked}
          onClick={() => void entry.activate?.()}
        >
          {entry.label}
          {entry.shortcut && (
            <MenuShortcutLabel shortcut={entry.shortcut} model={computerModel} />
          )}
        </MenubarCheckboxItem>
      );
    }

    return (
      <MenubarItem
        key={entry.id}
        disabled={!entry.enabled}
        className={hasCheckable ? "pl-8" : undefined}
        onClick={() => void entry.activate?.()}
      >
        {entry.label}
        {entry.shortcut && (
          <MenuShortcutLabel shortcut={entry.shortcut} model={computerModel} />
        )}
      </MenubarItem>
    );
  });
}
