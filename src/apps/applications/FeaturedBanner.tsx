import * as React from "react";
import { ChevronLeftIcon, ChevronRightIcon, PackageIcon } from "@/ui/components/ui/symbols";
import { _ } from "@/core/util/i18n";
import {
  fallbackTintForId,
  sampleIconTint,
  type FlatpakCatalogItem,
} from "./data";

export function FlatpakAppIcon({
  url,
  title,
  className,
}: {
  url?: string;
  title: string;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url || failed) {
    return (
      <div className={`piloti-apps-icon-box ${className ?? ""}`}>
        <PackageIcon className="size-1/2" />
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={title}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className={`piloti-apps-icon-box ${className ?? ""}`}
    />
  );
}

/**
 * Featured Flatpak carousel isolated in its own memoized component so periodic
 * slide advances only re-render this banner and never repaint large backdrops
 * with CSS blur filters.
 */
export const FeaturedBanner = React.memo(function FeaturedBanner({
  items,
  onSelect,
}: {
  items: readonly FlatpakCatalogItem[];
  onSelect: (id: string) => void;
}) {
  const [slideIndex, setSlideIndex] = React.useState(0);
  const [hovered, setHovered] = React.useState(false);
  const [pageHidden, setPageHidden] = React.useState(() =>
    typeof document !== "undefined" ? document.hidden : false,
  );

  React.useEffect(() => {
    if (typeof document === "undefined") return;
    const onVis = () => setPageHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  React.useEffect(() => {
    if (hovered || pageHidden || items.length < 2) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % items.length);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [hovered, pageHidden, items.length]);

  const activeIndex = items.length > 0 ? slideIndex % items.length : 0;
  const active = items[activeIndex] ?? null;

  const [tint, setTint] = React.useState<string>(() =>
    active ? fallbackTintForId(active.appId) : "#3584e4",
  );

  React.useEffect(() => {
    if (!active) return;
    let alive = true;
    setTint(fallbackTintForId(active.appId));
    void sampleIconTint(active.iconUrl, active.appId).then((sampled) => {
      if (alive) setTint(sampled);
    });
    return () => {
      alive = false;
    };
  }, [active]);

  if (!active) {
    return (
      <section
        aria-hidden="true"
        className="piloti-apps-featured"
      />
    );
  }

  return (
    <section
      aria-label={_("Featured applications")}
      onClick={(e) => e.stopPropagation()}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{ "--apps-banner-tint": tint } as React.CSSProperties}
      className="piloti-apps-featured"
    >
      <div key={active.id} className="piloti-apps-featured-backdrop" aria-hidden="true">
        {active.iconUrl && (
          <img src={active.iconUrl} alt="" draggable={false} className="piloti-apps-featured-glow" />
        )}
      </div>
      <div className="piloti-apps-featured-row">
        <button
          type="button"
          aria-label={_("Previous")}
          onClick={() =>
            setSlideIndex((prev) => (prev - 1 + items.length) % items.length)
          }
          className="piloti-apps-featured-nav"
        >
          <ChevronLeftIcon className="size-4" />
        </button>

        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelect(active.id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelect(active.id);
            }
          }}
          className="piloti-apps-featured-hero"
        >
          <FlatpakAppIcon
            url={active.iconUrl}
            title={active.title}
            className="size-20"
          />
          <div className="piloti-apps-featured-title">{active.title}</div>
          <p className="piloti-apps-featured-subtitle">{active.subtitle}</p>
        </div>

        <button
          type="button"
          aria-label={_("Next")}
          onClick={() => setSlideIndex((prev) => (prev + 1) % items.length)}
          className="piloti-apps-featured-nav"
        >
          <ChevronRightIcon className="size-4" />
        </button>
      </div>

      {items.length > 1 && (
        <div className="piloti-apps-featured-dots" aria-hidden="true">
          {items.map((item, idx) => (
            <span
              key={item.id}
              data-active={idx === activeIndex ? "true" : undefined}
              className="piloti-apps-featured-dot"
            />
          ))}
        </div>
      )}
    </section>
  );
});

