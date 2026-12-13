/** The focused app's own menus in the bar: those it exports, or the catalog's. */
import { ChevronsRightIcon } from "lucide-react";
import type { AppMenuSection } from "@/core/data/catalog";
import { announceSection } from "@/core/menubar/app-menus";
import { _ } from "@/core/util/i18n";
import type { RemoteGlobalMenu, RemoteMenuSection } from "@/core/xdg/xdg-app-menu";
import type { AppMenuItemState } from "@/platform/shared/app-bridge";
import { AppMenuItems } from "@/ui/components/elements/AppMenuItems";
import { MenubarContent, MenubarMenu, MenubarSub, MenubarSubContent, MenubarSubTrigger, MenubarTrigger } from "@/ui/components/ui/menubar";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { useWindowActions } from "@/ui/context/DesktopStateContext";
import { renderRemoteMenuItems } from "./remote-menu";
import { BAR_OVERFLOW_ATTRIBUTE, BAR_SECTION_ATTRIBUTE } from "./use-menu-overflow";

interface RemoteMenusProps {
  menu: RemoteGlobalMenu;
  sections: RemoteMenuSection[];
  /** How many fit; the others go under a "»" button at their end. */
  shown: number;
  model: "mac" | "pc";
}

/** The menus an app exports (XDG, D-Bus), or made of its shortcuts. */
export function RemoteMenus({ menu, sections, shown, model }: RemoteMenusProps) {
  const hidden = sections.slice(shown);
  const index = (section: RemoteMenuSection) => menu.sections.indexOf(section);
  return (
    <>
      {sections.slice(0, shown).map((section) => (
        <MenubarMenu
          key={`remote-${index(section)}-${section.title}`}
          onOpenChange={(open) => {
            if (open) announceSection(menu, section);
          }}
        >
          <MenubarTrigger {...{ [BAR_SECTION_ATTRIBUTE]: true }}>{section.title}</MenubarTrigger>
          <MenubarContent>{renderRemoteMenuItems(section.items, model)}</MenubarContent>
        </MenubarMenu>
      ))}
      {hidden.length > 0 && (
        <MenubarMenu
          onOpenChange={(open) => {
            if (open) hidden.forEach((section) => announceSection(menu, section));
          }}
        >
          <MenubarTrigger aria-label={_("More menus")} {...{ [BAR_OVERFLOW_ATTRIBUTE]: true }}>
            <SymbolicIcon name="view-more-horizontal" fallback={ChevronsRightIcon} />
          </MenubarTrigger>
          <MenubarContent>
            {renderRemoteMenuItems(
              hidden.map((section) => ({
                kind: "item" as const,
                id: `more-${index(section)}`,
                label: section.title,
                enabled: true,
                submenu: section.items,
              })),
              model,
            )}
          </MenubarContent>
        </MenubarMenu>
      )}
    </>
  );
}

interface CatalogMenusProps {
  sections: AppMenuSection[];
  /** How many fit; when omitted, all sections are shown. */
  shown?: number;
  menuState: Record<string, AppMenuItemState>;
  model: "mac" | "pc";
}

export function CatalogMenus({ sections, shown, menuState, model }: CatalogMenusProps) {
  const { handleMenuAction } = useWindowActions();
  const visible = shown === undefined ? sections : sections.slice(0, shown);
  const hidden = shown === undefined ? [] : sections.slice(shown);
  return (
    <>
      {visible.map((section) => (
        <MenubarMenu key={section.title}>
          <MenubarTrigger {...(shown !== undefined ? { [BAR_SECTION_ATTRIBUTE]: true } : {})}>
            {_(section.title)}
          </MenubarTrigger>
          <MenubarContent>
            <AppMenuItems
              items={section.items}
              menuState={menuState}
              onAction={handleMenuAction}
              computerModel={model}
            />
          </MenubarContent>
        </MenubarMenu>
      ))}
      {hidden.length > 0 && (
        <MenubarMenu>
          <MenubarTrigger aria-label={_("More menus")} {...{ [BAR_OVERFLOW_ATTRIBUTE]: true }}>
            <SymbolicIcon name="view-more-horizontal" fallback={ChevronsRightIcon} />
          </MenubarTrigger>
          <MenubarContent>
            {hidden.map((section) => (
              <MenubarSub key={section.title}>
                <MenubarSubTrigger>{_(section.title)}</MenubarSubTrigger>
                <MenubarSubContent>
                  <AppMenuItems
                    items={section.items}
                    menuState={menuState}
                    onAction={handleMenuAction}
                    computerModel={model}
                  />
                </MenubarSubContent>
              </MenubarSub>
            ))}
          </MenubarContent>
        </MenubarMenu>
      )}
    </>
  );
}
