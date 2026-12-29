import type * as React from "react";
import { cn } from "@/core/util/utils";

/**
 * The look of a setup assistant (the first-boot screen, the installer): one
 * rounded card on the backdrop, a round picture, a big light title, the page,
 * then the buttons. After the old Mac installers, in Adwaita colours.
 */
export function AssistantCard({
  className,
  flat,
  children,
}: {
  className?: string;
  /** The card is the whole window (an app window): no frame, no backdrop. */
  flat?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center overflow-y-auto bg-ui-group px-10 pb-6 pt-9 text-ui-label",
        flat
          ? "h-full w-full justify-center"
          : "max-h-full w-[min(640px,94vw)] rounded-2xl border border-ui-separator shadow-2xl",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** The round picture, the title and the line under it. */
export function AssistantHero({
  icon,
  title,
  subtitle,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center">
      <div
        aria-hidden
        className="mb-5 flex size-24 items-center justify-center rounded-full bg-ui-fill text-ui-accent shadow-inner [&_svg]:size-12"
      >
        {icon}
      </div>
      <h1 className="text-3xl font-light tracking-tight">{title}</h1>
      {subtitle ? <p className="mt-2 max-w-md text-ui-label-secondary">{subtitle}</p> : null}
    </div>
  );
}

/** The page between the title and the buttons. */
export function AssistantBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mt-6 flex w-full max-w-md flex-col gap-3", className)}>{children}</div>;
}

/** Back on the left, the main button on the right. */
export function AssistantFooter({ children }: { children: React.ReactNode }) {
  return <div className="mt-8 flex w-full max-w-md items-center justify-between gap-3">{children}</div>;
}

/** A thin bar, from 0 to 100; no value is a bar that moves. */
export function AssistantProgress({ percent, label }: { percent?: number; label?: React.ReactNode }) {
  return (
    <div className="w-full max-w-md">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1.5 w-full overflow-hidden rounded-full bg-ui-fill"
      >
        <div
          className={cn("h-full rounded-full bg-ui-accent transition-[width] duration-300", percent === undefined && "w-1/3 animate-pulse")}
          style={percent === undefined ? undefined : { width: `${Math.max(2, Math.min(100, percent))}%` }}
        />
      </div>
      {label ? <p className="mt-3 text-center text-ui-small text-ui-label-secondary">{label}</p> : null}
    </div>
  );
}

/** A list of exclusive choices (languages, disks), one row each. */
export function AssistantChoices({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col overflow-hidden rounded-xl border border-ui-separator">
      {children}
    </div>
  );
}

export function AssistantChoice({
  selected,
  disabled,
  icon,
  title,
  detail,
  onSelect,
}: {
  selected: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  title: React.ReactNode;
  detail?: React.ReactNode;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex items-center gap-3 px-4 py-3 text-left text-ui-body not-last:border-b not-last:border-ui-separator disabled:opacity-50",
        selected ? "bg-ui-accent text-ui-accent-foreground" : "enabled:hover:bg-ui-fill",
      )}
    >
      {icon ? <span className="flex size-8 shrink-0 items-center justify-center [&_svg]:size-7">{icon}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{title}</span>
        {detail ? (
          <span className={cn("truncate text-ui-small", selected ? "opacity-80" : "text-ui-label-secondary")}>{detail}</span>
        ) : null}
      </span>
    </button>
  );
}

/** A notice in the page: red for what erases or failed. */
export function AssistantNote({ tone = "info", children }: { tone?: "info" | "danger"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "danger" ? "alert" : "status"}
      className={cn("text-center text-ui-small", tone === "danger" ? "text-red-500" : "text-ui-label-secondary")}
    >
      {children}
    </p>
  );
}

/** The window's page: the card fills it. */
export function AssistantWindow({ children }: { children: React.ReactNode }) {
  // The window has no title bar of its own: the top strip moves it (data-window-drag-region).
  return (
    <div className="relative h-full w-full overflow-hidden bg-ui-group">
      <div data-window-drag-region="" aria-hidden className="absolute inset-x-0 top-0 z-10 h-10" />
      {children}
    </div>
  );
}
