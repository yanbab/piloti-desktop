import * as React from "react";
import { PackageIcon } from "@/ui/components/ui/symbols";
import type { PackageEntry } from "@/core/ports/package-source";
import { _ } from "@/core/util/i18n";
import { fallbackTintForId, type CatalogItem } from "./data";

export function PackageIconBox({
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
 * The featured slider, as AppFinder draws it: the icon, blown up, blurred and
 * saturated, fills the slide under a dark scrim; the app sits on the left with
 * its name, summary and one action, the dots at the bottom right. The blur is
 * on one image that changes only with the slide.
 */
export const FeaturedBanner = React.memo(function FeaturedBanner({
  items,
  categoryLabel,
  onSelect,
  action,
}: {
  items: readonly CatalogItem[];
  categoryLabel?: (item: CatalogItem) => string | undefined;
  onSelect: (entry: PackageEntry) => void;
  /** The slide's button (Install, Open…). */
  action?: (entry: PackageEntry) => React.ReactNode;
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

  if (!active) {
    return <section aria-hidden="true" className="piloti-apps-featured" />;
  }

  const { entry } = active;
  const category = categoryLabel?.(active);
  return (
    <section
      aria-label={_("Featured applications")}
      onClick={(e) => e.stopPropagation()}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{ "--apps-banner-tint": fallbackTintForId(entry.id) } as React.CSSProperties}
      className="piloti-apps-featured"
    >
      <div key={active.key} className="piloti-apps-featured-backdrop" aria-hidden="true">
        {entry.iconUrl && <img src={entry.iconUrl} alt="" draggable={false} className="piloti-apps-featured-glow" />}
        <div className="piloti-apps-featured-scrim" />
      </div>

      <div
        key={`${active.key}:hero`}
        role="button"
        tabIndex={0}
        onClick={() => onSelect(entry)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
          e.preventDefault();
          onSelect(entry);
        }}
        className="piloti-apps-featured-hero"
      >
        <PackageIconBox url={entry.iconUrl} title={entry.name} className="piloti-apps-featured-icon" />
        <div className="min-w-0 flex-1">
          <div className="piloti-apps-featured-eyebrow">
            <span>{_("Featured App")}</span>
            {category && <span className="piloti-apps-featured-chip">{category}</span>}
            {entry.version && <span className="piloti-apps-featured-chip">{entry.version}</span>}
          </div>
          <div className="piloti-apps-featured-title">{entry.name}</div>
          <p className="piloti-apps-featured-subtitle">{entry.summary}</p>
          {action && (
            <div className="piloti-apps-featured-action" onClick={(e) => e.stopPropagation()}>
              {action(entry)}
            </div>
          )}
        </div>
      </div>

      {items.length > 1 && (
        <div className="piloti-apps-featured-dots">
          {items.map((item, idx) => (
            <button
              key={item.key}
              type="button"
              aria-label={item.entry.name}
              aria-current={idx === activeIndex ? "true" : undefined}
              data-active={idx === activeIndex ? "true" : undefined}
              onClick={() => setSlideIndex(idx)}
              className="piloti-apps-featured-dot"
            />
          ))}
        </div>
      )}
    </section>
  );
});
