import * as React from "react";

/** A user's picture, or the first letter of their name. */
export function UserAvatar({ name, src }: { name: string; src?: string }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/10 text-ui-body font-semibold dark:bg-white/15">
      {src ? <img src={src} alt="" draggable={false} className="size-full object-cover" /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}
