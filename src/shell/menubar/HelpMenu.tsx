/** The Help menu: the search in every menu, and the app's help. */
import * as React from "react";
import type { AppDefinition } from "@/core/data/catalog";
import { listMenuCommands } from "@/core/menubar/all-commands";
import { announceSection } from "@/core/menubar/app-menus";
import type { EditMenuCommand } from "@/core/menubar/shell-items";
import { _ } from "@/core/util/i18n";
import { onShellEvent } from "@/core/windows/shell-events";
import type { AppMenuItemState } from "@/platform/shared/app-bridge";
import { MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarTrigger } from "@/ui/components/ui/menubar";
import { useSystemActions, useWindowActions } from "@/ui/context/DesktopStateContext";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { buildIssueUrl } from "./app-help-links";
import { HelpMenuSearch } from "./HelpMenuSearch";
import type { MenuBarWindow } from "./menubar-state";
import { renderRemoteMenuItems } from "./remote-menu";
import type { AppMenus } from "./use-app-menus";
import { useWindowMenuAction } from "@/ui/hooks/use-window-menu-action";

interface HelpMenuProps {
  app: AppDefinition;
  focusedWindow: MenuBarWindow | undefined;
  focusedWindowId: string | null | undefined;
  menus: AppMenus;
  menuState: Record<string, AppMenuItemState>;
  model: "mac" | "pc";
  onEdit: (command: EditMenuCommand) => void;
  onAbout: (app: AppDefinition) => void;
  /** Held by the bar: opening it can add a menu there. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function HelpMenu({
  app,
  focusedWindow,
  focusedWindowId,
  menus: { remoteMenu, plan },
  menuState,
  model,
  onEdit,
  onAbout,
  open,
  onOpenChange,
}: HelpMenuProps) {
  const { compositor } = useCapabilities();
  const { lockSession, requestPowerAction } = useSystemActions();
  const { handleMenuAction, launchApp, openWebUrl, setAboutOpen, setLauncherOpen, setControlPanelOpen } =
    useWindowActions();
  const windowAction = useWindowMenuAction(focusedWindowId);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const maximized = focusedWindow?.maximized;
  const alwaysOnTop = focusedWindow?.alwaysOnTop;
  const pinned = focusedWindow?.pinned;

  const commands = React.useMemo(
    () =>
      listMenuCommands(
        { app, remoteMenu, plan, menuState, compositor, window: focusedWindowId ? { maximized, alwaysOnTop, pinned } : undefined },
        {
          appAction: handleMenuAction,
          edit: onEdit,
          window: windowAction,
          about: () => setAboutOpen(performance.now()),
          aboutApp: () => onAbout(app),
          launch: (appId) => launchApp(appId),
          reload: () => window.location.reload(),
          lock: () => lockSession(),
          power: requestPowerAction,
        },
      ),
    [
      app,
      compositor,
      focusedWindowId,
      handleMenuAction,
      launchApp,
      lockSession,
      maximized,
      alwaysOnTop,
      pinned,
      menuState,
      onAbout,
      onEdit,
      plan,
      remoteMenu,
      requestPowerAction,
      setAboutOpen,
      windowAction,
    ],
  );

  React.useEffect(
    () =>
      onShellEvent("piloti:open-command-hud", () => {
        setLauncherOpen(false);
        setControlPanelOpen(false);
        onOpenChange(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      }),
    [onOpenChange, setControlPanelOpen, setLauncherOpen],
  );

  // On a discovered menu it only shows for the command search.
  if (plan.discovered && !open) return null;

  const reportIssue = () => {
    const issueUrl = buildIssueUrl(app.id === "desktop" ? "Piloti Desktop" : app.name);
    if (compositor) openWebUrl(issueUrl, { title: _("Report Issue") });
    else window.open(issueUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <MenubarMenu
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (next) announceSection(remoteMenu, plan.helpSection);
      }}
    >
      <MenubarTrigger>{_("Help")}</MenubarTrigger>
      <MenubarContent className="w-[22rem]">
        <HelpMenuSearch
          commands={commands}
          model={model}
          inputRef={searchInputRef}
          onRun={(command) => {
            onOpenChange(false);
            // Let the menu close (and focus return) before running the command.
            requestAnimationFrame(() => command.run());
          }}
        />
        {plan.helpItems.length > 0 && (
          <>
            <MenubarSeparator />
            {renderRemoteMenuItems(plan.helpItems, model)}
          </>
        )}
        <MenubarSeparator />
        <MenubarItem onClick={reportIssue}>{_("Report issue…")}</MenubarItem>
      </MenubarContent>
    </MenubarMenu>
  );
}
