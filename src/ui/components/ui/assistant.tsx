import type * as React from "react";
import { cn } from "@/core/util/utils";

/**
 * The look of a setup assistant (the first-boot screen, the installer): one
 * rounded card on the backdrop, a round picture, a big light title, the page,
 * then the buttons. After the old Mac installers, in Adwaita colours.
 */
export function AssistantCard({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex w-[min(640px,94vw)] max-h-[94vh] flex-col items-center overflow-y-auto rounded-2xl border border-ui-separator bg-ui-group px-10 pb-6 pt-9 text-ui-label shadow-2xl",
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
