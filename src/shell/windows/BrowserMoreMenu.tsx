import { EllipsisVerticalIcon } from "lucide-react";
import { headerButtonClass } from "@/ui/components/elements/header-bar";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/ui/components/ui/dropdown-menu";
import { _ } from "@/core/util/i18n";
import { formatBrowserZoom } from "@/shell/windows/browser-zoom";
import type { BrowserCommand } from "@/shell/windows/browser-shortcuts";

/** The Browser's "More" menu: the commands that have no button of their own. */
export function BrowserMoreMenu({
  run,
  isBrowserApp,
  compositor,
  hasUrl,
  bookmarked,
  zoom,
  onPrint,
}: {
  run: (command: BrowserCommand) => boolean;
  /** The Browser (tabs, history, bookmarks), not a web app's window. */
  isBrowserApp: boolean;
  compositor: boolean;
  hasUrl: boolean;
  bookmarked: boolean;
  zoom: number;
  onPrint: () => void;
}) {
  const item = (label: string, command: BrowserCommand, disabled = false) => (
    <DropdownMenuItem disabled={disabled} onClick={() => run(command)}>
      {label}
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={_("More Options")}
        title={_("More Options")}
        data-slot="browser-more"
        className={headerButtonClass}
      >
        <SymbolicIcon name="view-more" fallback={EllipsisVerticalIcon} className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        {isBrowserApp && (
          <>
            {item(_("New Tab"), { kind: "new-tab" })}
            {item(_("New Window"), { kind: "new-window" })}
            {item(_("Reopen Closed Tab"), { kind: "reopen-tab" })}
            {item(_("Duplicate Tab"), { kind: "duplicate-tab" }, !hasUrl)}
            <DropdownMenuSeparator />
            {item(bookmarked ? _("Remove Bookmark") : _("Add Bookmark"), { kind: "toggle-bookmark" }, !hasUrl)}
            {item(_("Bookmarks"), { kind: "show-bookmarks" })}
            {item(_("History"), { kind: "show-history" })}
            {item(_("Downloads"), { kind: "show-downloads" })}
            {item(_("Home Page"), { kind: "home" })}
            <DropdownMenuSeparator />
          </>
        )}
        {item(_("Zoom In"), { kind: "zoom-in" })}
        {item(_("Zoom Out"), { kind: "zoom-out" })}
        {item(`${_("Reset Zoom")} (${formatBrowserZoom(zoom)})`, { kind: "zoom-reset" }, Math.abs(zoom - 1) < 0.001)}
        <DropdownMenuSeparator />
        {compositor && item(_("Find…"), { kind: "find" })}
        {compositor && <DropdownMenuItem onClick={onPrint}>{_("Print…")}</DropdownMenuItem>}
        {isBrowserApp && item(_("View Source"), { kind: "view-source" }, !hasUrl)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
