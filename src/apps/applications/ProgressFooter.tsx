import * as React from "react";
import { ChevronDownIcon, ChevronUpIcon, XIcon } from "@/ui/components/ui/symbols";
import { Button } from "@/ui/components/ui/button";
import { _ } from "@/core/util/i18n";
import type { ActiveOperation } from "./data";

function statusHeading(op: ActiveOperation): string {
  if (op.status === "error") return _("Failed");
  if (op.status === "canceled") return _("Canceled");
  if (op.status === "done") return _("Completed");
  switch (op.kind) {
    case "installing":
      return _("Installing…");
    case "removing":
      return _("Removing…");
    case "updating":
      return _("Updating…");
    case "refreshing":
      return _("Refreshing…");
  }
}

/**
 * Footer bar showing the latest Flatpak command output and progress bar.
 * Clicking the progress bar expands a live output details panel underneath.
 */
export const ProgressFooter = React.memo(function ProgressFooter({
  operation,
  expanded,
  onToggleExpanded,
  onCancel,
  onDismiss,
}: {
  operation: ActiveOperation | null;
  expanded: boolean;
  onToggleExpanded: () => void;
  onCancel: () => void;
  onDismiss: () => void;
}) {
  const logRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!expanded || !logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [expanded, operation?.logs.length]);

  if (!operation) return null;

  const isRunning = operation.status === "running";
  const tone =
    operation.status === "error"
      ? "error"
      : operation.kind === "removing"
        ? "removing"
        : "default";

  return (
    <div className="piloti-apps-progress-footer">
      <div className="piloti-apps-progress-bar-row">
        <div className="piloti-apps-progress-status-group">
          <span
            data-status={operation.status}
            className="piloti-apps-progress-kind"
          >
            {statusHeading(operation)}
          </span>
          {operation.statusMessage && (
            <span
              title={operation.statusMessage}
              className="piloti-apps-progress-line"
            >
              {operation.statusMessage}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="applications-progress-details"
            aria-label={
              expanded ? _("Hide progress details") : _("Show progress details")
            }
            title={
              expanded ? _("Hide progress details") : _("Show progress details")
            }
            onClick={onToggleExpanded}
            className="piloti-apps-progress-trigger"
          >
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              {...(operation.progress !== null
                ? { "aria-valuenow": operation.progress }
                : {})}
              className="piloti-apps-progress-track"
            >
              {operation.progress === null && isRunning ? (
                <div
                  data-indeterminate="true"
                  data-tone={tone}
                  className="piloti-apps-progress-fill"
                />
              ) : (
                <div
                  data-tone={tone}
                  style={{
                    width: `${operation.progress ?? (operation.status === "done" ? 100 : 0)}%`,
                  }}
                  className="piloti-apps-progress-fill"
                />
              )}
            </div>
            {operation.progress !== null && (
              <span className="piloti-apps-progress-pct">
                {operation.progress}%
              </span>
            )}
            {expanded ? (
              <ChevronUpIcon className="size-3.5" />
            ) : (
              <ChevronDownIcon className="size-3.5" />
            )}
          </button>

          {isRunning ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={_("Cancel")}
              onClick={onCancel}
            >
              <XIcon className="mr-1 size-3" />
              {_("Cancel")}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={_("Dismiss")}
              onClick={onDismiss}
            >
              <XIcon className="mr-1 size-3" />
              {_("Close")}
            </Button>
          )}
        </div>
      </div>

      {expanded && (
        <div
          id="applications-progress-details"
          className="piloti-apps-progress-details"
        >
          <div className="piloti-apps-progress-details-meta">
            <span className="truncate">$ {operation.command}</span>
            <span className="shrink-0">
              {_("%d lines", operation.logs.length)}
            </span>
          </div>
          <div ref={logRef} className="piloti-apps-progress-logs">
            {operation.logs.map((entry) => (
              <div
                key={entry.id}
                data-stream={entry.stream}
                className="piloti-apps-log-line"
              >
                {entry.text}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

