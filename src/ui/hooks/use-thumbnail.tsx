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

const observerCallbacks = new WeakMap<Element, () => void>();
let sharedObserver: IntersectionObserver | null = null;

function getSharedObserver(): IntersectionObserver {
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries, obs) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const cb = observerCallbacks.get(entry.target);
          observerCallbacks.delete(entry.target);
          obs.unobserve(entry.target);
          cb?.();
        }
      },
      { rootMargin: "120px" },
    );
  }
  return sharedObserver;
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
    const observer = getSharedObserver();
    observerCallbacks.set(node, () => setVisible(true));
    observer.observe(node);
    return () => {
      observerCallbacks.delete(node);
      observer.unobserve(node);
    };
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
