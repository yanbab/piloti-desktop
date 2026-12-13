/** The list's columns to show, on a right click on its header. */
import { LIST_COLUMN_IDS, toggleListColumn, type ListColumnId } from "@/core/files/list-columns";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { MENU_ITEM_CLASS } from "@/ui/components/ui/menu-styles";
import { PointMenu } from "@/ui/components/ui/point-menu";

export function ColumnsMenu({
  at,
  columns,
  onChange,
  onClose,
}: {
  at: { x: number; y: number };
  columns: ListColumnId[];
  onChange: (columns: ListColumnId[]) => void;
  onClose: () => void;
}) {
  return (
    <PointMenu x={at.x} y={at.y} onClose={onClose}>
        {LIST_COLUMN_IDS.filter((id) => id !== "name" && id !== "location").map((id) => (
          <button
            key={id}
            type="button"
            role="menuitemcheckbox"
            aria-checked={columns.includes(id)}
            onClick={() => onChange(toggleListColumn(columns, id))}
            className={cn(MENU_ITEM_CLASS, "w-full text-left hover:bg-ui-menu-highlight")}
          >
            <span className="w-4 shrink-0">{columns.includes(id) ? "✓" : ""}</span>
            {_(
              id === "kind"
                ? "Kind"
                : id === "size"
                  ? "Size"
                  : id === "opened"
                    ? "Opened"
                    : id === "modified"
                      ? "Modified"
                      : "Created",
            )}
          </button>
        ))}
    </PointMenu>
  );
}
