/** Folders' header: Back and Forward, the address or the filter, the trash's buttons, the view. */
import * as React from "react";
import { StarIcon as LucideStarIcon } from "lucide-react";
import { filesViewMenuItems } from "@/apps/files/files-constants";
import type { FolderView } from "@/apps/files/folder-view";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { emitShellEvent } from "@/core/windows/shell-events";
import { useWindowMenuState } from "@/platform/shared/app-bridge";
import { AddressBar } from "@/ui/components/address-bar/AddressBar";
import type { AddressField } from "@/ui/components/address-bar/use-address-field";
import { AppMenuItems } from "@/ui/components/elements/AppMenuItems";
import { HeaderBar, HeaderButton, HeaderSplitArrow, HeaderSplitButton, HeaderSplitMain } from "@/ui/components/elements/header-bar";
import { Button } from "@/ui/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/ui/components/ui/dropdown-menu";
import { HeaderSearch } from "@/ui/components/ui/header-search";
import { InfoPaneToggle, type useInfoPane } from "@/ui/components/ui/info-pane";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, FolderIcon, LayoutGridIcon, ListIcon, Trash2Icon } from "@/ui/components/ui/symbols";

// Back and Forward are a pair: go-previous and go-next. ChevronRightIcon is the tree's pan-end, another shape.
const BackIcon = ({ className }: { className?: string }) => (
  <SymbolicIcon name="go-previous" fallback={ChevronLeftIcon} className={className} />
);
const ForwardIcon = ({ className }: { className?: string }) => (
  <SymbolicIcon name="go-next" fallback={ChevronRightIcon} className={className} />
);

export interface FilesHeaderProps {
  windowId?: string;
  title: string;
  field: AddressField;
  isTrashView: boolean;
  isEmpty: boolean;
  /** `null` where a location cannot be a favorite. */
  favorite: boolean | null;
  onToggleFavorite: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onNavigate: (delta: number) => void;
  searchOpen: boolean;
  onSearchOpenChange: (open: boolean) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onRestoreAll: () => void;
  onEmptyTrash: () => void;
  viewMode: FolderView["view"];
  onViewModeChange: (view: FolderView["view"]) => void;
  infoPane: ReturnType<typeof useInfoPane>;
  computerModel: DesktopSettings["computerModel"];
}

export function FilesHeader({
  windowId,
  title,
  field,
  isTrashView,
  isEmpty,
  favorite,
  onToggleFavorite,
  canGoBack,
  canGoForward,
  onNavigate,
  searchOpen,
  onSearchOpenChange,
  searchQuery,
  onSearchQueryChange,
  searchInputRef,
  onRestoreAll,
  onEmptyTrash,
  viewMode,
  onViewModeChange,
  infoPane,
  computerModel,
}: FilesHeaderProps) {
  const viewMenuState = useWindowMenuState(windowId ?? null);
  return (
    <HeaderBar className="[&>[data-slot=header-bar-start]]:flex-1">
      <HeaderBar.Start>
        <HeaderButton
          icon={BackIcon}
          label={_("Back")}
          disabled={!canGoBack}
          onClick={() => onNavigate(-1)}
        />
        <HeaderButton
          icon={ForwardIcon}
          label={_("Forward")}
          disabled={!canGoForward}
          onClick={() => onNavigate(1)}
        />
        {/* Searching, the filter field takes the address bar's place. */}
        {searchOpen ? (
          <HeaderSearch
            fill
            showToggle={false}
            className="ml-1"
            open={searchOpen}
            onOpenChange={onSearchOpenChange}
            query={searchQuery}
            onQueryChange={onSearchQueryChange}
            placeholder={_("Filter files")}
            inputRef={searchInputRef}
          />
        ) : (
          <AddressBar
            boxed
            field={field}
            label={_("Folder path")}
            suggestionsLabel={_("Folders")}
            className="ml-1"
            inputClassName="font-mono"
            leading={
              isTrashView ? (
                <Trash2Icon className="size-4" />
              ) : (
                <FolderIcon className="size-4" />
              )
            }
            trailing={
              favorite !== null && (
                <button
                  type="button"
                  aria-pressed={favorite}
                  title={favorite ? _("Remove from Favorites") : _("Add to Favorites")}
                  aria-label={favorite ? _("Remove from Favorites") : _("Add to Favorites")}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onToggleFavorite}
                  className={cn(
                    "flex items-center justify-center transition-colors hover-fill:bg-black/8 dark:hover-fill:bg-white/10",
                    favorite ? "text-ui-accent" : "opacity-70"
                  )}
                >
                  <SymbolicIcon
                    name={favorite ? "starred" : "non-starred"}
                    fallback={LucideStarIcon}
                    className={cn("size-4", favorite && "fill-current")}
                  />
                </button>
              )
            }
          >
            <span className="font-medium text-ui-label">{_(title)}</span>
          </AddressBar>
        )}
        {/* Room to take the window by: the address bar is a button over the
            whole header, so in its own process nothing else would drag it. */}
        <span aria-hidden className="w-1.5 shrink-0 self-stretch" />
      </HeaderBar.Start>
      <HeaderBar.End>
        <HeaderSearch
          field={false}
          open={searchOpen}
          onOpenChange={onSearchOpenChange}
          query={searchQuery}
          onQueryChange={onSearchQueryChange}
          placeholder={_("Filter files")}
          inputRef={searchInputRef}
        />

        {isTrashView && (
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={isEmpty}
              onClick={onRestoreAll}
            >
              {_("Restore All")}
            </Button>
            <Button size="sm" variant="secondary" disabled={isEmpty} onClick={onEmptyTrash}>
              {_("Empty Trash")}
            </Button>
          </>
        )}
        {/* Split button, as in Nautilus: the first half switches between the
            list and the grid (its icon is the view it switches to), the
            second half opens the same View menu as the menu bar. */}
        <HeaderSplitButton>
        <HeaderSplitMain
          icon={viewMode === "grid" ? ListIcon : LayoutGridIcon}
          label={viewMode === "grid" ? _("List view") : _("Grid view")}
          onClick={() => onViewModeChange(viewMode === "grid" ? "list" : "grid")}
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<HeaderSplitArrow icon={ChevronDownIcon} label={_("View")} />}
          />
          <DropdownMenuContent align="end" className="min-w-56">
            <AppMenuItems
              items={filesViewMenuItems()}
              menuState={viewMenuState}
              onAction={(actionId) => {
                if (!windowId) return;
                emitShellEvent("piloti:app-action", { windowId, actionId });
              }}
              computerModel={computerModel}
            />
          </DropdownMenuContent>
        </DropdownMenu>
        </HeaderSplitButton>
        <InfoPaneToggle pane={infoPane} />
      </HeaderBar.End>
    </HeaderBar>
  );
}
