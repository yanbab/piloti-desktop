/** The shell's Edit menu, for an app that has none of its own. */
import { editMenuItems, type EditMenuCommand } from "@/core/menubar/shell-items";
import { _ } from "@/core/util/i18n";
import { MenuShortcutLabel } from "@/ui/components/elements/AppMenuItems";
import { MenubarItem, MenubarSeparator } from "@/ui/components/ui/menubar";
import { BarContent, BarMenu, BarTrigger } from "./bar-menu";
import { BAR_SECTION_ATTRIBUTE } from "./use-menu-overflow";

interface EditMenuProps {
  model: "mac" | "pc";
  onCommand: (command: EditMenuCommand) => void;
}

export function EditMenu({ model, onCommand }: EditMenuProps) {
  return (
    <BarMenu>
      <BarTrigger {...{ [BAR_SECTION_ATTRIBUTE]: true }}>{_("Edit")}</BarTrigger>
      <BarContent>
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
      </BarContent>
    </BarMenu>
  );
}
