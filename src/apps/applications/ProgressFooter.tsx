import * as React from "react";
import { ChevronDownIcon, ChevronUpIcon, XIcon } from "@/ui/components/ui/symbols";
import { SquareIcon } from "lucide-react";
import { _ } from "@/core/util/i18n";
import { startPointerDrag } from "@/ui/dnd/pointer-drag";
import type { Operation } from "@/core/packages/operations";
import { activityLabel } from "./activity";

/** A per-viewer preference, like the widths of the side panels. */
const LOG_HEIGHT_KEY = "piloti.panel.applications-log";

const clampLogHeight = (height: number) => Math.max(80, Math.min(window.innerHeight * 0.7, height));

function readLogHeight(): number {
  const stored = Number(window.localStorage.getItem(LOG_HEIGHT_KEY));
  return stored > 0 ? clampLogHeight(stored) : 200;
}

/** "GIMP: Installing 2/3 45%": the program's words, or a heading while it has none. */
function statusLine(op: Operation): string {
  const text = op.message || activityLabel(op);
  return op.title ? _("%s: %s", op.title, text) : text;
}

/**
 * Footer bar showing the latest output of the running command and progress bar.
 * Clicking the progress bar expands a live output details panel underneath.
 */
export const ProgressFooter = React.memo(function ProgressFooter({
  operation,
  expanded,
  onToggleExpanded,
  onCancel,
  onDismiss,
  waiting,
}: {
  operation: Operation | null;
  /** How many more wait for it to end. */
  waiting: number;
  onDismiss: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  onCancel: () => void;
}) {
  const logRef = React.useRef<HTMLDivElement | null>(null);
  const [logHeight, setLogHeight] = React.useState(readLogHeight);
  const resize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !logRef.current) return;
    e.preventDefault();
    const start = logRef.current.getBoundingClientRect().height;
    let height = start;
    startPointerDrag(e, {
      threshold: 0,
      captureElement: e.currentTarget,
      onMove: (_ev, { dy }) => {
        height = clampLogHeight(start - dy);
        setLogHeight(height);
      },
      onEnd: () => window.localStorage.setItem(LOG_HEIGHT_KEY, String(Math.round(height))),
    });
  };

  React.useEffect(() => {
    if (!expanded || !logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [expanded, operation?.logs.length]);

  const details = expanded && (
    <div id="applications-progress-details" className="piloti-apps-progress-details">
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={_("Resize")}
        data-window-no-drag
        className="piloti-apps-progress-resize"
        onPointerDown={resize}
      />
      <div ref={logRef} className="piloti-apps-progress-logs" style={{ height: logHeight }}>
        {operation?.logs.map((entry) => (
          <div key={entry.id} data-stream={entry.stream} className="piloti-apps-log-line">
            {entry.text}
          </div>
        ))}
      </div>
    </div>
  );

  if (!operation) {
    if (!expanded) return null;
    return (
      <div className="piloti-apps-progress-footer">
        <div className="piloti-apps-progress-bar-row">
          <span className="piloti-apps-progress-line">{_("Ready")}</span>
          <button
            type="button"
            aria-label={_("Hide progress details")}
            title={_("Hide progress details")}
            onClick={onToggleExpanded}
            className="piloti-apps-progress-trigger"
          >
            <ChevronDownIcon className="size-3.5" />
          </button>
        </div>
        {details}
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
          <span
            data-status={operation.status}
            title={statusLine(operation)}
            className="piloti-apps-progress-line"
          >
            {statusLine(operation)}
          </span>
          {waiting > 0 && (
            <span className="piloti-apps-badge shrink-0">
              {waiting === 1 ? _("1 waiting") : _("%d waiting", waiting)}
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
              title={operation.cancelable ? _("Cancel") : _("It cannot be stopped safely any more")}
              disabled={!operation.cancelable}
              onClick={onCancel}
              className="piloti-apps-progress-stop"
            >
              <SquareIcon className="size-2.5" fill="currentColor" />
            </button>
          )}
          {operation.status === "error" && (
            <button
              type="button"
              aria-label={_("Dismiss")}
              title={_("Dismiss")}
              onClick={onDismiss}
              className="piloti-apps-icon-btn"
            >
              <XIcon className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {details}
    </div>
  );
});

