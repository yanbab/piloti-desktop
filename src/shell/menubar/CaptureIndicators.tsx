/** The bar's signs that the camera, microphone or screen is in use. */
import { useCaptureActivity } from "@/shell/menubar/capture-activity";
import { CapturingKind } from "@domicile-desktop/sdk/portal";
import { PauseIcon, PlayIcon, SquareIcon } from "lucide-react";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { useSystemActions, useSystemBackendsSelector } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

export function CaptureIndicators() {
  const captureActivity = useCaptureActivity();
  const capturingSessions = useSystemBackendsSelector((s) => s.capturingSessions);
  const { stopCapturing, pauseRecording, resumeRecording } = useSystemActions();
  return (
    <>
      {captureActivity && (
        <span
          role="img"
          aria-label={captureActivity === "camera" ? _("Camera in use") : _("Microphone in use")}
          title={captureActivity === "camera" ? _("Camera in use") : _("Microphone in use")}
          className={cn(
            "mr-1 flex h-full shrink-0 items-center px-1",
          )}
        >
          <span
            className={cn(
              "size-2 rounded-full",
              captureActivity === "camera" ? "bg-red-500" : "bg-orange-500",
            )}
          />
        </span>
      )}
      {capturingSessions.map((cap) => {
        const isRec = cap.kind === CapturingKind.Recording;
        const paused = isRec && cap.runningSinceMs === undefined;
        return (
          <div
            key={cap.id}
            className="mr-1 flex h-[22px] shrink-0 items-center gap-1 rounded-full bg-rose-500/85 px-2 text-ui-caption font-semibold text-white"
          >
            <span className="size-1.5 animate-pulse rounded-full bg-white" />
            <span>
              {isRec
                ? paused ? "Paused" : "REC"
                : cap.kind === CapturingKind.Agent ? cap.agent : "Sharing"}
            </span>
            {isRec && (
              <button
                type="button"
                aria-label={paused ? _("Resume Recording") : _("Pause Recording")}
                onClick={() =>
                  paused ? resumeRecording(cap.id) : pauseRecording(cap.id)
                }
                className="rounded-full p-0.5 hover-fill:bg-white/20"
              >
                {paused ? (
                  <SymbolicIcon name="media-playback-start" fallback={PlayIcon} className="size-2.5" />
                ) : (
                  <SymbolicIcon name="media-playback-pause" fallback={PauseIcon} className="size-2.5" />
                )}
              </button>
            )}
            <button
              type="button"
              aria-label={_("Stop Capture")}
              onClick={() => stopCapturing(cap.id)}
              className="rounded-full p-0.5 hover-fill:bg-white/20"
            >
              <SymbolicIcon name="media-playback-stop" fallback={SquareIcon} className="size-2.5 fill-current" />
            </button>
          </div>
        );
      })}
    </>
  );
}
