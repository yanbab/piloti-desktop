/** What Folders asks before losing files for good. */
import { _ } from "@/core/util/i18n";
import { ConfirmDialog } from "@/ui/components/ui/confirm-dialog";

export type FilesConfirmation =
  | { kind: "empty-trash" }
  | { kind: "permanent-delete"; items: readonly { id: string; path: string; name?: string }[] };

export function FilesConfirmDialog({
  action,
  onConfirm,
  onCancel,
}: {
  action: FilesConfirmation;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      destructive
      title={
        action.kind === "empty-trash"
          ? _("Empty Trash?")
          : action.items.length === 1
            ? _(
                "Delete \"%s\" permanently?",
                action.items[0]?.name ??
                  action.items[0]?.path.split("/").pop() ??
                  "",
              )
            : _(
                "Delete %d items permanently?",
                action.items.length,
              )
      }
      description={
        action.kind === "empty-trash"
          ? _(
              "All items in the Trash will be permanently deleted. This action cannot be undone.",
            )
          : _("This action cannot be undone.")
      }
      confirmLabel={
        action.kind === "empty-trash"
          ? _("Empty Trash")
          : _("Delete Permanently")
      }
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
