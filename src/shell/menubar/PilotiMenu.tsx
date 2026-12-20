/** The system menu, under Piloti's logo. */
import * as React from "react";
import { captureLaunchOriginFromElement } from "@/core/windows/launch-origin";
import { _ } from "@/core/util/i18n";
import { MenuShortcutLabel } from "@/ui/components/elements/AppMenuItems";
import { PilotiLogo } from "@/ui/components/elements/PilotiLogo";
import { MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarTrigger } from "@/ui/components/ui/menubar";
import { useSystemActions, useWindowActions } from "@/ui/context/DesktopStateContext";
import { useAltKey } from "@/ui/hooks/use-alt-key";

export function PilotiMenu({ model }: { model: "mac" | "pc" }) {
  const altHeld = useAltKey();
  const { lockSession, requestPowerAction, executePowerAction } = useSystemActions();
  const { launchApp, setAboutOpen, setLauncherOpen, setControlPanelOpen } = useWindowActions();
  const pilotiTriggerRef = React.useRef<HTMLButtonElement | null>(null);

  // Ctrl+Escape opens it.
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && !e.metaKey && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setLauncherOpen(false);
        setControlPanelOpen(false);
        requestAnimationFrame(() => {
          pilotiTriggerRef.current?.focus();
          if (pilotiTriggerRef.current?.getAttribute("aria-expanded") !== "true") {
            pilotiTriggerRef.current?.click();
          }
        });
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [setControlPanelOpen, setLauncherOpen]);

  // Alt does it at once, without asking.
  const handlePowerMenuClick = (
    action: "logout" | "suspend" | "restart" | "poweroff",
    event: React.MouseEvent
  ) => {
    if (event.altKey || altHeld) {
      void executePowerAction(action);
    } else {
      requestPowerAction(action);
    }
  };

  return (
    <MenubarMenu>
      <MenubarTrigger
        ref={pilotiTriggerRef}
        aria-label={_("Piloti Menu")}
        data-back-accent
        data-back-keep
        className="gap-1.5 rounded-none rounded-r-ui-control pl-2.5 pr-2 font-semibold tracking-tight"
      >
        <PilotiLogo className="size-4.5" />
      </MenubarTrigger>
      <MenubarContent alignOffset={6}>
        <MenubarItem onClick={() => setAboutOpen(performance.now())}>
          {_("About")}
        </MenubarItem>
        <MenubarSeparator />
        <MenubarItem
          onClick={(e) => {
            captureLaunchOriginFromElement(e.currentTarget);
            launchApp("settings");
          }}
        >
          {_("Settings…")}
          <MenuShortcutLabel
            shortcut="Alt+,"
            model={model}
          />
        </MenubarItem>
        <MenubarItem
          onClick={(e) => {
            captureLaunchOriginFromElement(e.currentTarget);
            launchApp("applications");
          }}
        >
          {_("App Market…")}
        </MenubarItem>
        <MenubarSeparator />
        <MenubarItem onClick={(e) => handlePowerMenuClick("suspend", e)}>
          {altHeld ? _("Suspend") : _("Suspend…")}
        </MenubarItem>
        <MenubarItem onClick={(e) => handlePowerMenuClick("restart", e)}>
          {altHeld ? _("Restart") : _("Restart…")}
        </MenubarItem>
        <MenubarItem onClick={(e) => handlePowerMenuClick("poweroff", e)}>
          {altHeld ? _("Turn Off") : _("Turn Off…")}
        </MenubarItem>
        <MenubarSeparator />
        <MenubarItem onClick={() => lockSession()}>
          {_("Lock the Screen")}
          <MenuShortcutLabel
            shortcut="⌘L"
            model={model}
          />
        </MenubarItem>
        <MenubarItem onClick={(e) => handlePowerMenuClick("logout", e)}>
          {altHeld ? _("Log Out") : _("Log Out…")}
        </MenubarItem>
      </MenubarContent>
    </MenubarMenu>
  );
}
