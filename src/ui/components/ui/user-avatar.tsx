import { cn } from "@/core/util/utils";

/** A user's picture, or the first letter of their name. */
export function UserAvatar({ name, src, className }: { name: string; src?: string; className?: string }) {
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/10 text-ui-body font-semibold dark:bg-white/15", className)}>
      {src ? <img src={src} alt="" draggable={false} className="size-full object-cover" /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** The picture's bytes as an address; the browser tells the format from them. */
export function pictureUrl(bytes: Uint8Array | null): string | undefined {
  return bytes?.length ? URL.createObjectURL(new Blob([bytes.slice()], bytes[0] === 0x3c ? { type: "image/svg+xml" } : {})) : undefined;
}
