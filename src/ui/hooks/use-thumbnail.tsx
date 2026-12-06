import * as React from "react";
import { mayHaveThumbnail } from "@/platform/shared/fs-bridge";
import { usePiloti } from "@/platform/shared/piloti";

/**
 * The thumbnail of a file via `piloti.vfs.thumbnail` (shared XDG cache or
 * generated on Linux, image data/thumbnail in the demo). Nothing is asked until
 * `visible`, so a folder only pays for what shows. An edited file (new
 * `modifiedMs`) is asked again.
 */
export function useThumbnail(
  path: string,
  name: string,
  kind: string,
  modifiedMs: number | undefined,
  visible: boolean,
): string | undefined {
  return useThumbnailState(path, name, kind, modifiedMs, visible).url;
}

/** Like `useThumbnail`, plus `pending`: one may still come (asked for, not answered). */
export function useThumbnailState(
  path: string,
  name: string,
  kind: string,
  modifiedMs: number | undefined,
  visible: boolean,
): { url: string | undefined; pending: boolean } {
  const piloti = usePiloti();
  const [state, setState] = React.useState<{ url?: string; settled: boolean }>({ settled: false });
  const wanted = kind === "file" && mayHaveThumbnail(name);

  React.useEffect(() => {
    setState({ settled: false });
    if (!wanted || !visible) return;
    let cancelled = false;
    void piloti.vfs
      .thumbnail(path, { generate: true })
      .then((found) => {
        if (!cancelled) setState({ url: found, settled: true });
      })
      .catch(() => {
        if (!cancelled) setState({ settled: true });
      });
    return () => {
      cancelled = true;
    };
  }, [piloti, wanted, visible, path, modifiedMs]);

  return { url: state.url, pending: wanted && !state.settled };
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
  children: (thumbnailUrl: string | undefined, pending: boolean) => React.ReactNode;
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
  const { url: found, pending } = useThumbnailState(
    item.path,
    item.name,
    item.kind,
    item.modifiedMs,
    visible && !item.thumbnailUrl,
  );
  return (
    <div ref={ref} className="size-full">
      {children(item.thumbnailUrl ?? found, pending && !item.thumbnailUrl)}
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

/** What a thumbnail's frame shows until it arrives: the window's own background, so nothing flashes. */
export function ThumbnailPlaceholder() {
  return (
    <div className="flex size-full scale-[1.12] items-center justify-center rounded-[2px] border border-ui-separator bg-ui-window p-[2px]" />
  );
}
