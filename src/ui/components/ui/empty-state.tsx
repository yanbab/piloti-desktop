import * as React from "react";

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
}

/**
 * Centered placeholder shown inside a pane when a folder is empty or failed to open.
 */
export function EmptyState({ icon, title, description }: EmptyStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1.5 px-6 text-center text-ui-label-tertiary">
      {icon}
      <span className={description ? "text-ui-body font-medium text-ui-label" : "text-ui-body"}>
        {title}
      </span>
      {description && (
        <span className="max-w-md text-ui-caption text-ui-label-tertiary">
          {description}
        </span>
      )}
    </div>
  );
}

