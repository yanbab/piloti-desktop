import * as React from "react";

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  tone?: "default" | "error";
  /** A button (or two) under the text: "Open Files…". */
  action?: React.ReactNode;
}

/**
 * The empty state of the desktop: a symbolic icon, a title, sometimes a description and a button.
 * Centered placeholder shown inside a pane when a folder is empty or failed to open.
 * Styled via `styles/components/empty-state.css`.
 */
export function EmptyState({
  icon,
  title,
  description,
  tone = "default",
  action,
}: EmptyStateProps) {
  return (
    <div className="ui-empty-state">
      <div
        className="ui-empty-state-icon"
        data-tone={tone === "error" ? "error" : undefined}
      >
        {icon}
      </div>
      <span
        className="ui-empty-state-title"
        data-has-description={description ? "" : undefined}
      >
        {title}
      </span>
      {description && (
        <span className="ui-empty-state-description">{description}</span>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
