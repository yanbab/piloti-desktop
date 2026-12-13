/** The shell's Edit menu, for an app that has none of its own. */
import { editMenuItems, type EditMenuCommand } from "@/core/menubar/shell-items";
import { _ } from "@/core/util/i18n";
import { MenuShortcutLabel } from "@/ui/components/elements/AppMenuItems";
import { MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarTrigger } from "@/ui/components/ui/menubar";

interface EditMenuProps {
  model: "mac" | "pc";
  onCommand: (command: EditMenuCommand) => void;
}

export function EditMenu({ model, onCommand }: EditMenuProps) {
  return (
    <MenubarMenu>
      <MenubarTrigger>{_("Edit")}</MenubarTrigger>
      <MenubarContent>
        {editMenuItems().map((item, i) =>
          item ? (
            <MenubarItem key={item.action} onClick={() => onCommand(item.action)}>
              {item.label}
              <MenuShortcutLabel shortcut={item.shortcut} model={model} />
            </MenubarItem>
          ) : (
            <MenubarSeparator key={i} />
          ),
        )}
      </MenubarContent>
    </MenubarMenu>
  );
}
