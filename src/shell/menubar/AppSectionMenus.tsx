/** One of the focused app's own menus in the bar: one it exports, or the catalog's. */
import type { AppMenuSection } from "@/core/data/catalog";
import { announceSection } from "@/core/menubar/app-menus";
import { _ } from "@/core/util/i18n";
import type { RemoteGlobalMenu, RemoteMenuSection } from "@/core/xdg/xdg-app-menu";
import type { AppMenuItemState } from "@/platform/shared/app-bridge";
import { AppMenuItems } from "@/ui/components/elements/AppMenuItems";
import { useWindowActions } from "@/ui/context/DesktopStateContext";
import { BarContent, BarMenu, BarTrigger } from "./bar-menu";
import { renderRemoteMenuItems } from "./remote-menu";
import { BAR_SECTION_ATTRIBUTE } from "./use-menu-overflow";

interface RemoteMenuProps {
  menu: RemoteGlobalMenu;
  section: RemoteMenuSection;
  model: "mac" | "pc";
}

/** A menu an app exports (XDG, D-Bus), or made of its shortcuts. */
export function RemoteSectionMenu({ menu, section, model }: RemoteMenuProps) {
  return (
    <BarMenu
      onOpenChange={(open) => {
        if (open) announceSection(menu, section);
      }}
    >
      <BarTrigger {...{ [BAR_SECTION_ATTRIBUTE]: true }}>{section.title}</BarTrigger>
      <BarContent>{renderRemoteMenuItems(section.items, model)}</BarContent>
    </BarMenu>
  );
}

interface CatalogMenuProps {
  section: AppMenuSection;
  menuState: Record<string, AppMenuItemState>;
  model: "mac" | "pc";
}

export function CatalogSectionMenu({ section, menuState, model }: CatalogMenuProps) {
  const { handleMenuAction } = useWindowActions();
  return (
    <BarMenu>
      <BarTrigger {...{ [BAR_SECTION_ATTRIBUTE]: true }}>{_(section.title)}</BarTrigger>
      <BarContent>
        <AppMenuItems items={section.items} menuState={menuState} onAction={handleMenuAction} computerModel={model} />
      </BarContent>
    </BarMenu>
  );
}
