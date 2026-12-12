import * as React from "react";
import { ClipboardListIcon, ImageIcon, TextIcon } from "lucide-react";
import { clipboardLine, searchClipboard, type ClipboardEntry } from "@/core/clipboard/clipboard-history";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { Command, CommandInput, CommandItem, CommandList } from "@/ui/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/ui/components/ui/dialog";
import { EmptyState } from "@/ui/components/ui/empty-state";
import { XIcon } from "@/ui/components/ui/symbols";
import { useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { usePopupSurface } from "@/ui/hooks/popup-layer";

interface ClipboardPanelProps {
  open: boolean;
  /** The history is kept (Settings ▸ System). */
  enabled: boolean;
  entries: readonly ClipboardEntry[];
  onClose: () => void;
  /** Puts a row back on the clipboard. */
  onCopy: (id: number) => void;
  /** The same, then pastes it where the keyboard was. */
  onPaste: (id: number) => void;
  onRemove: (ids: readonly number[]) => void;
}

/** What was copied, newest first: type to search, Enter to paste. */
export function ClipboardPanel({ open, onClose, ...content }: ClipboardPanelProps) {
  // On the popup layer, which takes the keyboard from an app's window and gives it back.
  usePopupSurface(open, onClose);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        variant="menu"
        showBackdrop={false}
        showCloseButton={false}
        data-keeps-edit-target=""
        className="top-[16vh] translate-y-0 sm:max-w-[480px]"
      >
        <DialogTitle className="sr-only">{_("Clipboard History")}</DialogTitle>
        <ClipboardList onClose={onClose} {...content} />
      </DialogContent>
    </Dialog>
  );
}

function ClipboardList({
  enabled,
  entries,
  onClose,
  onCopy,
  onPaste,
  onRemove,
}: Omit<ClipboardPanelProps, "open">) {
  const updateSettings = useUpdateSettings();
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState("");
  const shown = React.useMemo(() => searchClipboard(entries, query, _("Image")), [entries, query]);
  const at = Math.max(0, shown.findIndex((entry) => String(entry.id) === selected));
  const active = shown[at];

  const remove = (entry: ClipboardEntry) => {
    const index = shown.indexOf(entry);
    const next = shown[index + 1] ?? shown[index - 1];
    if (entry === active) setSelected(next ? String(next.id) : "");
    onRemove([entry.id]);
  };

  return (
    <Command
      label={_("Clipboard History")}
      shouldFilter={false}
      value={active ? String(active.id) : ""}
      onValueChange={setSelected}
      onKeyDown={(e) => {
        const field = e.target instanceof HTMLInputElement ? e.target : null;
        if (!active || !field) return;
        const atEnd = field.selectionStart === field.value.length;
        if (e.key === "Delete" && atEnd) {
          e.preventDefault();
          remove(active);
        } else if (
          (e.ctrlKey || e.metaKey) &&
          !e.altKey &&
          !e.shiftKey &&
          e.key.toLowerCase() === "c" &&
          field.selectionStart === field.selectionEnd
        ) {
          e.preventDefault();
          onCopy(active.id);
          onClose();
        }
      }}
    >
      <CommandInput
        autoFocus
        placeholder={_("Search what you copied")}
        value={query}
        onValueChange={(next) => {
          setQuery(next);
          setSelected("");
        }}
        onClear={() => setQuery("")}
      />
      {!enabled ? (
        <div className="h-52">
          <EmptyState
            icon={<ClipboardListIcon />}
            title={_("Clipboard history is off")}
            action={<Button onClick={() => updateSettings({ clipboardHistory: true })}>{_("Turn On")}</Button>}
          />
        </div>
      ) : shown.length === 0 ? (
        <div className="h-52">
          <EmptyState
            icon={<ClipboardListIcon />}
            title={query ? _("Nothing copied matches") : _("Nothing copied yet")}
            description={query ? undefined : _("Text and images you copy are listed here until you log out.")}
          />
        </div>
      ) : (
        <CommandList className="max-h-[min(22rem,50vh)]">
          {shown.map((entry) => (
            <CommandItem
              key={entry.id}
              value={String(entry.id)}
              data-checked={entry.current || undefined}
              aria-label={`${entry.image ? `${_("Image")} ` : ""}${clipboardLine(entry.preview)}`}
              className="h-auto min-h-8 py-1.5"
              onSelect={() => {
                onClose();
                onPaste(entry.id);
              }}
            >
              {entry.image ? <ImageIcon /> : <TextIcon />}
              {entry.thumbnail ? (
                <span className="flex min-w-0 flex-1 items-center gap-2.5">
                  <img src={entry.thumbnail} alt="" className="h-14 max-w-40 rounded-ui-control object-contain" />
                  <span className="truncate text-ui-label-secondary">{entry.preview}</span>
                </span>
              ) : (
                <span className="line-clamp-2 min-w-0 flex-1 break-words">{clipboardLine(entry.preview)}</span>
              )}
              <button
                type="button"
                tabIndex={-1}
                aria-label={_("Remove")}
                title={_("Remove")}
                // The row would be chosen, and the field lose the keyboard.
                onPointerDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  remove(entry);
                }}
                className="invisible flex size-5 shrink-0 cursor-default items-center justify-center rounded-full group-data-[selected=true]/command-item:visible active:bg-black/10 dark:active:bg-white/15"
              >
                <XIcon className="size-3" strokeWidth={2.5} />
              </button>
            </CommandItem>
          ))}
        </CommandList>
      )}
      {enabled && entries.length > 0 && (
        <div className="flex shrink-0 items-center gap-3 border-t border-ui-grid py-2 pr-2 pl-4">
          <span className="min-w-0 flex-1 truncate text-ui-small text-ui-label-secondary">
            {_("Enter: paste · Ctrl+C: copy · Delete: remove")}
          </span>
          <Button variant="secondary" size="sm" onClick={() => onRemove(entries.map((entry) => entry.id))}>
            {_("Clear All")}
          </Button>
        </div>
      )}
    </Command>
  );
}
