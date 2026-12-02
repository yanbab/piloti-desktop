import * as React from "react";
import { headerButtonClass } from "@/ui/components/elements/header-bar";
import { ChevronDownIcon, GlobeIcon, PlusIcon } from "lucide-react";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { SymbolicAppIcon } from "@/ui/components/common/WindowMenuButton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/ui/components/ui/dropdown-menu";
import { useWindowManager } from "@/ui/context/DesktopStateContext";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { APP_MODULES } from "@/core/data/app-modules";
import { APP_CATALOG } from "@/core/data/catalog";
import { isSingleWindowApp } from "@/core/windows/single-window-apps";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

/** The same icon button as the rest of the browser toolbar. */
const TOOLBAR_BUTTON = `${headerButtonClass} text-ui-label-secondary`;
/** In the tab bar (36px), 24px like the window controls, not the header bar's 32px. */
const COMPACT_BUTTON = `${headerButtonClass.replace("size-ui-toolbar", "size-6")} text-ui-label-secondary`;

/**
 * + opens a web page tab; the chevron lists what else can open in a tab: the
 * app modules (native only), each with its symbolic icon as in the window
 * menu. Apps with a single window never take a tab.
 */
export function BrowserNewTabButton({
  windowId,
  appId = "browser",
  className,
  compact,
}: {
  windowId: string;
  /** The window's app: only the Browser has the menu; any other app's + opens one more of itself. */
  appId?: string;
  className?: string;
  /** Sized for the tab bar rather than the header bar. */
  compact?: boolean;
}) {
  const buttonClass = compact ? COMPACT_BUTTON : TOOLBAR_BUTTON;
  const { openBrowserTab, openModuleTab } = useWindowManager();
  const { compositor } = useCapabilities();
  const tabApps = React.useMemo(
    () =>
      APP_MODULES.flatMap((m) => {
        const app = APP_CATALOG.find((a) => a.id === m.id || a.builtinComponent === m.id);
        const appId = app?.id ?? m.appId ?? m.id;
        return isSingleWindowApp(appId) ? [] : [{ id: m.id, appId, name: app?.name ?? m.id }];
      }),
    []
  );
  if (appId !== "browser") {
    // Terminal, Editor, Viewer, Folders: a new tab is another one of the same app.
    const own = APP_MODULES.find((m) => (m.appId ?? m.id) === appId);
    if (!own) return null;
    return (
      <div data-slot="new-tab-split" className={cn("flex shrink-0 items-center gap-1", className)}>
        <button
          type="button"
          title={_("New Tab")}
          aria-label={_("New Tab")}
          data-window-no-drag
          onClick={() => openModuleTab(windowId, own.id)}
          className={buttonClass}
        >
          <SymbolicIcon name="list-add" fallback={PlusIcon} className="size-4" />
        </button>
      </div>
    );
  }
  return (
    <div data-slot="new-tab-split" className={cn("flex shrink-0 items-center gap-1", className)}>
      <button
        type="button"
        title={_("New Tab")}
        aria-label={_("New Tab")}
        data-window-no-drag
        onClick={() => openBrowserTab(windowId)}
        className={buttonClass}
      >
        <SymbolicIcon name="list-add" fallback={PlusIcon} className="size-4" />
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={_("New Tab With…")}
          title={_("New Tab With…")}
          data-window-no-drag
          className={buttonClass}
        >
          <SymbolicIcon name="pan-down" fallback={ChevronDownIcon} className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onClick={() => openBrowserTab(windowId)}>
            <SymbolicIcon name="web-browser" fallback={GlobeIcon} className="size-4" />
            {_("Web Page")}
          </DropdownMenuItem>
          {compositor && tabApps.length > 0 && <DropdownMenuSeparator />}
          {compositor &&
            tabApps.map((app) => (
              <DropdownMenuItem key={app.id} onClick={() => openModuleTab(windowId, app.id)}>
                <SymbolicAppIcon appId={app.appId} />
                {app.name}
              </DropdownMenuItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
