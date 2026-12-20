import { isCloseOnLeft } from "@/ui/components/ui/window";
import * as React from "react";
import { AppWindowIcon } from "lucide-react";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { countRender } from "@/core/util/render-stats";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/ui/components/ui/dropdown-menu";
import {
  useWindowActions,
  useWindowManagerSelector,
  useDesktopSettings,
} from "@/ui/context/DesktopStateContext";
import { shallowEqual } from "@/ui/context/windows/window-manager-store";
import { useOptionalApps } from "@/ui/context/AppsContext";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { APP_MODULES } from "@/core/data/app-modules";
import { isSingleWindowApp } from "@/core/windows/single-window-apps";
import { emitShellEvent } from "@/core/windows/shell-events";
import { windowShortcutLabel } from "@/core/windows/window-shortcuts";
import { windowMenuItems, type WindowMenuItem } from "@/core/menubar/shell-items";
import { formatMenuShortcut } from "@/core/windows/menu-shortcuts";
import { useWindowMenuAction } from "@/ui/hooks/use-window-menu-action";
import {
  getWindowMenuItems,
  subscribeWindowPresentation,
} from "@/core/windows/window-presentation";

export const WindowMenuButton = React.memo(function WindowMenuButton({
  windowId,
  side,
  extraItems,
}: {
  windowId?: string;
  /** Draws only when this is the side opposite the window controls. */
  side?: "left" | "right";
  appId?: string;
  iconUrl?: string;
  iconName?: string;
  isWebApp?: boolean;
  extraItems?: React.ReactNode;
}) {
  countRender("WindowMenuButton");
  const settings = useDesktopSettings(["showWindowMenu", "windowButtonLayout"]);
  const [open, setOpen] = React.useState(false);

  if (!settings.showWindowMenu) {
    return null;
  }
  const menuSide = isCloseOnLeft(settings.windowButtonLayout) ? "right" : "left";
  if (side && side !== menuSide) {
    return null;
  }

  return (
    <DropdownMenu
      open={open}
      onOpenChange={setOpen}
    >
      <DropdownMenuTrigger
        aria-label={_("Window menu")}
        data-window-menu=""
        // A bare symbol in the sidebar icons' colour, focused window or not,
        // full when pressed or open. Sized like Close; mx-0.5
        // keeps it centred 23px from the edge, above the sidebar icons.
        className="mx-0.5 flex size-6 shrink-0 cursor-default select-none items-center justify-center rounded-full text-[color-mix(in_oklab,var(--ui-label)_85%,transparent)] outline-none *:opacity-85 active:*:opacity-100 data-popup-open:*:opacity-100 active:text-black data-popup-open:text-black dark:active:text-white dark:data-popup-open:text-white"
      >
        <WindowMenuIcon windowId={windowId} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={menuSide === "left" ? "start" : "end"}>
        {extraItems && (
          <>
            {extraItems}
            {windowId && <DropdownMenuSeparator />}
          </>
        )}
        {windowId && (
          <WindowMenuItems windowId={windowId} onSelect={() => setOpen(false)} />
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});

/** The symbolic icon of the window's app (see `SymbolicAppIcon`). */
function WindowMenuIcon({ windowId }: { windowId?: string }) {
  const appId = useWindowManagerSelector(
    (wm) => wm.windows.find((w) => w.id === windowId)?.appId
  );
  return <SymbolicAppIcon appId={appId} />;
}

/**
 * The symbolic version of an app's icon, drawn in the text colour; a generic
 * app symbol when the icon theme has none, nothing while it loads. The same
 * glyph as the window menu button, for menus that list apps.
 */
export function SymbolicAppIcon({ appId, className }: { appId?: string; className?: string }) {
  const load = useOptionalApps()?.loadSymbolicAppIcon;
  // undefined while loading, null when there is none.
  const [url, setUrl] = React.useState<string | null>();

  React.useEffect(() => {
    let stale = false;
    void Promise.resolve(appId ? load?.(appId) : undefined).then((next) => {
      if (!stale) setUrl(next ?? null);
    });
    return () => {
      stale = true;
    };
  }, [appId, load]);

  if (!url) {
    return url === null ? (
      <SymbolicIcon name="application-x-executable" fallback={AppWindowIcon} className={cn("size-4", className)} />
    ) : (
      <span className={cn("inline-block size-4 shrink-0", className)} />
    );
  }
  const mask = `url("${url}") center / contain no-repeat`;
  return (
    <span
      aria-hidden="true"
      data-slot="window-menu-icon"
      className={cn("inline-block size-4 shrink-0 bg-current", className)}
      style={{ mask, WebkitMask: mask }}
    />
  );
}

/**
 * The window's own entries: those of the menu bar's Window menu
 * (`windowMenuItems`), then plugin entries and Force Quit. One list for the
 * window menu button and the titlebar right-click menu.
 */
export function WindowMenuItems({
  windowId,
  onSelect,
}: {
  windowId: string;
  /** Called after any entry runs (e.g. to close a controlled menu). */
  onSelect?: () => void;
}) {
  const windowAction = useWindowMenuAction(windowId);
  const model = useDesktopSettings(["computerModel"]).computerModel;
  const { maximized, pinned, alwaysOnTop, appId } = useWindowManagerSelector(
    (wm) => {
      const win = wm.windows.find((w) => w.id === windowId);
      return {
        appId: win?.appId,
        maximized: Boolean(win?.maximized),
        pinned: Boolean(win?.pinned),
        alwaysOnTop: Boolean(win?.alwaysOnTop),
      };
    },
    shallowEqual,
  );
  const pluginItems = React.useSyncExternalStore(
    subscribeWindowPresentation,
    getWindowMenuItems,
    getWindowMenuItems,
  );
  const visiblePluginItems = pluginItems.filter(
    (item) => item.visible?.(windowId) ?? true
  );
  // Its windows and tabs are in the File menu; a frozen app has no menu left.
  const canForceQuit =
    Boolean(appId) && !isSingleWindowApp(appId!) && APP_MODULES.some((m) => (m.appId ?? m.id) === appId);
  const run = (fn: () => void) => () => {
    fn();
    onSelect?.();
  };
  const items = windowMenuItems({ maximized, pinned, alwaysOnTop });
  const closeIndex = items.findIndex((item) => item?.action === "close");
  const renderItem = (item: WindowMenuItem | null, i: number) => {
    if (!item) return <DropdownMenuSeparator key={`sep-${i}`} />;
    const shortcut = item.shortcut ? (
      <DropdownMenuShortcut>{formatMenuShortcut(item.shortcut, model)}</DropdownMenuShortcut>
    ) : null;
    return item.checked !== undefined ? (
      <DropdownMenuCheckboxItem
        key={item.action}
        checkAt="end"
        checked={item.checked}
        onCheckedChange={run(() => windowAction(item.action))}
      >
        {item.label}
      </DropdownMenuCheckboxItem>
    ) : (
      <DropdownMenuItem key={item.action} onClick={run(() => windowAction(item.action))}>
        {item.label}
        {shortcut}
      </DropdownMenuItem>
    );
  };

  return (
    <>
      {/* Up to the separator before Close. */}
      {items.slice(0, closeIndex - 1).map(renderItem)}
      {visiblePluginItems.length > 0 && <DropdownMenuSeparator />}
      {visiblePluginItems.map((item) =>
        // Plugins register English labels; known ones are translated.
        item.checked ? (
          <DropdownMenuCheckboxItem
            key={item.id}
            checkAt="end"
            checked={item.checked(windowId)}
            onCheckedChange={run(() => item.onSelect(windowId))}
          >
            {_(item.label)}
          </DropdownMenuCheckboxItem>
        ) : (
          <DropdownMenuItem key={item.id} onClick={run(() => item.onSelect(windowId))}>
            {_(item.label)}
          </DropdownMenuItem>
        ),
      )}
      {items.slice(closeIndex - 1).map((item, i) => renderItem(item, closeIndex - 1 + i))}
      {canForceQuit && (
        <DropdownMenuItem
          onClick={run(() => emitShellEvent("piloti:module-window-action", { instance: "", action: "force-quit" }))}
        >
          {_("Force Quit…")}
          <DropdownMenuShortcut>
            {formatMenuShortcut(windowShortcutLabel("force-quit", appId === "terminal") ?? "", model)}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
    </>
  );
}
