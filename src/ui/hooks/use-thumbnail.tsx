import * as React from "react";
import { mayHaveThumbnail } from "@/platform/shared/fs-bridge";
import { usePiloti } from "@/platform/shared/piloti";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

/**
 * The thumbnail of a file on a real disk: the shared XDG cache, or one made when
 * missing. Nothing is asked until `visible`, so a folder only pays for what shows.
 * An edited file (new `modifiedMs`) is asked again.
 */
export function useThumbnail(
  path: string,
  name: string,
  kind: string,
  modifiedMs: number | undefined,
  visible: boolean,
): string | undefined {
  const piloti = usePiloti();
  const { realFilesystem } = useCapabilities();
  const [url, setUrl] = React.useState<string>();
  const wanted = realFilesystem && kind === "file" && mayHaveThumbnail(name);

  React.useEffect(() => {
    setUrl(undefined);
    if (!wanted || !visible) return;
    let cancelled = false;
    void piloti.vfs
      .thumbnail(path, { generate: true })
      .then((found) => {
        if (!cancelled) setUrl(found);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [piloti, wanted, visible, path, modifiedMs]);

  return url;
}

/** Renders `children` with the item's thumbnail once it scrolls into view. */
export function LazyThumbnail({
  item,
  children,
}: {
  item: { path: string; name: string; kind: string; modifiedMs?: number; thumbnailUrl?: string };
  children: (thumbnailUrl: string | undefined) => React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return setVisible(true);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const found = useThumbnail(item.path, item.name, item.kind, item.modifiedMs, visible && !item.thumbnailUrl);
  return (
    <div ref={ref} className="size-full">
      {children(item.thumbnailUrl ?? found)}
    </div>
  );
}

/** A thumbnail framed like a photo print. */
export function ThumbnailFrame({ url }: { url: string }) {
  return (
    <div className="flex size-full scale-[1.12] items-center justify-center rounded-[2px] border border-black bg-white p-[2px] shadow-xs">
      <img src={url} alt="" draggable={false} className="size-full rounded-[1px] object-cover" />
    </div>
  );
}
