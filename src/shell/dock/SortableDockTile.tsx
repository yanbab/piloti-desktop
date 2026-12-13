import * as React from "react";
import { useSortable } from "@dnd-kit/sortable";
import { dragShuffleTransition } from "@/ui/fx/drag-feedback";

/** Binds one pinned dock tile to dnd-kit's sortable list (springy neighbour shuffle). */
export function SortableDockTile({
  id,
  children,
}: {
  id: string;
  children: (sortable: ReturnType<typeof useSortable>) => React.ReactNode;
}) {
  const sortable = useSortable({
    id,
    transition: dragShuffleTransition,
  });
  return <>{children(sortable)}</>;
}
