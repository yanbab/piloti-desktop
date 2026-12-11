/**
 * The building blocks of the Browser's own pages (`apps/browser-pages/`): a
 * scrolling column with a title, rows, and tiles for sites. The apps lay them
 * out; how they look is here.
 */
import * as React from "react";
import { cn } from "@/core/util/utils";
import {
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
} from "@/ui/components/ui/grouped-form";

/** A page: a centered column on the window's background, scrolling by itself. */
export function BrowserPageFrame({
  title,
  actions,
  children,
  wide,
}: {
  title?: string;
  /** Buttons at the right of the title. */
  actions?: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div data-slot="browser-page" className="h-full w-full overflow-y-auto bg-ui-window text-ui-label">
      <div className={cn("mx-auto flex w-full flex-col gap-6 px-6 py-8", wide ? "max-w-4xl" : "max-w-2xl")}>
        {title && (
          <div className="flex items-center gap-3">
            <h1 className="min-w-0 flex-1 truncate text-ui-title font-semibold">{title}</h1>
            {actions}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function BrowserPageHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="px-1 text-ui-small font-semibold text-ui-label-secondary">{children}</h2>;
}

/** Rows in one rounded group, as in the Settings panes. */
export function BrowserPageList({ children }: { children: React.ReactNode }) {
  return <GroupedFormGroup>{children}</GroupedFormGroup>;
}

export function BrowserPageRow({
  title,
  subtitle,
  meta,
  onOpen,
  actions,
  leading,
}: {
  title: string;
  subtitle?: string;
  meta?: string;
  onOpen?: () => void;
  actions?: React.ReactNode;
  leading?: React.ReactNode;
}) {
  return (
    <GroupedFormRow>
      {leading}
      <GroupedFormRowLabel>
        <button type="button" onClick={onOpen} className="flex w-full min-w-0 flex-col items-start text-left focus-visible:ui-focus-ring">
          <GroupedFormRowTitle>{title}</GroupedFormRowTitle>
          {subtitle && <GroupedFormRowDescription>{subtitle}</GroupedFormRowDescription>}
        </button>
      </GroupedFormRowLabel>
      <GroupedFormRowControl>
        {meta && <span className="text-ui-small tabular-nums text-ui-label-secondary">{meta}</span>}
        {actions}
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}

/** A coloured letter for a site: no request to any server for an icon. */
export function SiteLetter({ site, className }: { site: string; className?: string }) {
  let hash = 0;
  for (const ch of site) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return (
    <span
      aria-hidden
      style={{ backgroundColor: `hsl(${hash} 45% 45%)` }}
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-ui-control text-ui-body font-semibold text-white uppercase",
        className,
      )}
    >
      {site.replace(/^www\./, "").charAt(0) || "·"}
    </span>
  );
}

/** A site to open from the New Tab page. */
export function BrowserPageTile({ title, site, onOpen }: { title: string; site: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-24 flex-col items-center gap-1.5 rounded-ui-box p-2 text-center hover:bg-ui-fill-secondary focus-visible:ui-focus-ring"
    >
      <SiteLetter site={site} className="size-12 rounded-ui-box text-ui-title" />
      <span className="w-full truncate text-ui-small">{title}</span>
    </button>
  );
}

/** The wide search field of the New Tab page. */
export function BrowserPageSearch(props: React.ComponentProps<"input">) {
  return (
    <input
      type="text"
      {...props}
      className="h-11 w-full rounded-full border border-ui-separator bg-ui-field px-5 text-ui-title text-ui-label outline-none focus-visible:ui-focus-ring placeholder:text-ui-label-secondary"
    />
  );
}

export function BrowserPageNote({ children, pre }: { children: React.ReactNode; pre?: boolean }) {
  return <p className={cn("px-1 text-ui-small text-ui-label-secondary", pre && "whitespace-pre-wrap")}>{children}</p>;
}
