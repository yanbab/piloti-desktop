/** The Help menu: the search in every menu, and the app's help. */
import * as React from "react";
import type { AppDefinition } from "@/core/data/catalog";
import { listMenuCommands } from "@/core/menubar/all-commands";
import { announceSection } from "@/core/menubar/app-menus";
import type { EditMenuCommand } from "@/core/menubar/shell-items";
import { _ } from "@/core/util/i18n";
import { onShellEvent } from "@/core/windows/shell-events";
import type { AppMenuItemState } from "@/platform/shared/app-bridge";
import { MenubarItem, MenubarSeparator } from "@/ui/components/ui/menubar";
import { BarContent, BarMenu, BarTrigger } from "./bar-menu";
import { BAR_SECTION_ATTRIBUTE } from "./use-menu-overflow";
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
  /**
   * "bar": drawn in the bar. "floating": cut from the bar, only there to anchor
   * the command search (an invisible trigger at its end). Under "»" it is
   * drawn inside an OverflowScope, with "bar" or "floating" left unset.
   */
  placement?: "bar" | "floating" | "overflow";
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
  placement = "bar",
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
        if (placement === "overflow") return;
        setLauncherOpen(false);
        setControlPanelOpen(false);
        onOpenChange(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      }),
    [onOpenChange, placement, setControlPanelOpen, setLauncherOpen],
  );

  // On a discovered menu it only shows for the command search.
  if (plan.discovered && (!open || placement === "overflow")) return null;
  const controlled = placement !== "overflow";

  const reportIssue = () => {
    const issueUrl = buildIssueUrl(app.id === "desktop" ? "Piloti Desktop" : app.name);
    if (compositor) openWebUrl(issueUrl, { title: _("Report Issue") });
    else window.open(issueUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <BarMenu
      open={controlled ? open : undefined}
      onOpenChange={(next) => {
        if (controlled) onOpenChange(next);
        if (next) announceSection(remoteMenu, plan.helpSection);
      }}
    >
      <BarTrigger
        {...(placement === "floating"
          ? { className: "invisible absolute top-0 right-0 pointer-events-none", tabIndex: -1, "aria-hidden": true }
          : { [BAR_SECTION_ATTRIBUTE]: true })}
      >
        {_("Help")}
      </BarTrigger>
      <BarContent className="w-[22rem]">
        <HelpMenuSearch
          commands={commands}
          model={model}
          inputRef={searchInputRef}
          onRun={(command) => {
            if (controlled) onOpenChange(false);
            else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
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
      </BarContent>
    </BarMenu>
  );
}
