import * as React from "react";
import { ChevronDownIcon, ChevronUpIcon, } from "@/ui/components/ui/symbols";
import { SquareIcon } from "lucide-react";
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
  alwaysShow = false,
  expanded,
  onToggleExpanded,
  onCancel,
}: {
  operation: ActiveOperation | null;
  alwaysShow?: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
  onCancel: () => void;
}) {
  const logRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!expanded || !logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [expanded, operation?.logs.length]);

  if (!operation) {
    if (!alwaysShow) return null;
    return (
      <div className="piloti-apps-progress-footer">
        <div className="piloti-apps-progress-bar-row">
          <div className="piloti-apps-progress-status-group">
            <span className="piloti-apps-progress-kind">{_("Ready")}</span>
          </div>
        </div>
      </div>
    );
  }

  const isRunning = operation.status === "running";
  const showProgressBar = isRunning || operation.status === "error";
  const tone = operation.status === "error" ? "error" : "default";

  return (
    <div className="piloti-apps-progress-footer">
      <div className="piloti-apps-progress-bar-row">
        <div className="piloti-apps-progress-status-group">
          {/* The program's own words; a heading only while it has none. */}
          <span
            data-status={operation.status}
            title={operation.statusMessage || undefined}
            className="piloti-apps-progress-line"
          >
            {operation.statusMessage || statusHeading(operation)}
          </span>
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
            {showProgressBar && (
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
                      width: `${operation.progress ?? 0}%`,
                    }}
                    className="piloti-apps-progress-fill"
                  />
                )}
              </div>
            )}
            {expanded ? (
              <ChevronUpIcon className="size-3.5" />
            ) : (
              <ChevronDownIcon className="size-3.5" />
            )}
          </button>

          {isRunning && (
            <button
              type="button"
              aria-label={_("Cancel")}
              title={_("Cancel")}
              onClick={onCancel}
              className="piloti-apps-progress-stop"
            >
              <SquareIcon className="size-2.5" fill="currentColor" />
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div
          id="applications-progress-details"
          className="piloti-apps-progress-details"
        >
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

