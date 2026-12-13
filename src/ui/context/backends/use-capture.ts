import { HOST_CANCELED } from "@/core/files/host-result";
import * as React from "react";
import { useCapturing } from "@domicile-desktop/react/portals";
import { ScreenshotKeptKind } from "@domicile-desktop/sdk/system";
import { getEngine } from "@/core/ports/engine";
import type { Piloti } from "@/platform/shared/piloti";
import { _ } from "@/core/util/i18n";
import { type CaptureBackend, demoCapture, type Notify } from "@/core/ports/capture";
import { captureOpenAction } from "@/core/files/capture-files";
import { playEventSound, type EventSoundSettings } from "@/platform/shared/event-sounds";

interface CaptureHost {
  piloti: Piloti;
  pushNotification: Notify;
  sound: EventSoundSettings;
}

const NO_SESSIONS: never[] = [];

/** Screenshots and recordings through Domicile. */
function useNativeCapture({ piloti, pushNotification, sound }: CaptureHost): CaptureBackend {
  const capturingSessions = useCapturing() ?? NO_SESSIONS;

  const takeScreenshot = React.useCallback(async () => {
    console.info("[Piloti] control-panel: screenshot");
    const res = await piloti.capture.screenshot();
    res.match({
      Ok: (kept) => {
        playEventSound(piloti, "screenshot", sound);
        if (kept.kind === ScreenshotKeptKind.Saved) {
          pushNotification({
            appName: "Screenshot",
            summary: _("Screenshot Saved"),
            body: kept.path,
            actions: [{ key: `open:${kept.path}`, label: _("Open") }],
          });
        } else {
          pushNotification({
            appName: "Screenshot",
            summary: _("Screenshot Copied to Clipboard"),
            body: _("Ready to paste in any application."),
          });
        }
      },
      Err: (error) => {
        if (error.kind === HOST_CANCELED) return;
        console.warn("[Piloti] screenshot failed", error);
        pushNotification({ appName: "Screenshot", summary: _("Screenshot Failed"), body: error.message });
      },
    });
  }, [piloti, pushNotification, sound]);

  const startScreenRecording = React.useCallback(async () => {
    console.info("[Piloti] control-panel: screen recording");
    const res = await piloti.capture.screenRecord();
    res.match({
      Ok: (filePath) => {
        pushNotification({
          appName: "Screen Recorder",
          summary: _("Screen Recording Saved"),
          body: filePath,
          actions: [captureOpenAction(filePath)],
        });
      },
      Err: (error) => {
        if (error.kind === HOST_CANCELED) return;
        console.warn("[Piloti] screen recording failed", error);
        pushNotification({ appName: "Screen Recorder", summary: _("Screen Recording Failed"), body: error.message });
      },
    });
  }, [piloti.capture, pushNotification]);

  return React.useMemo<CaptureBackend>(
    () => ({
      capturingSessions,
      takeScreenshot,
      startScreenRecording,
      stopCapturing: (id) => void piloti.portals.stopCapturing(id),
      pauseRecording: (id) => void piloti.portals.pauseRecording(id),
      resumeRecording: (id) => void piloti.portals.resumeRecording(id),
      discardRecording: (id) => void piloti.portals.discardRecording(id),
    }),
    [capturingSessions, takeScreenshot, startScreenRecording, piloti.portals],
  );
}

/** The engine's capture backend; which one never changes while the shell runs. */
export function useCapture(host: CaptureHost): CaptureBackend {
  const useBackend = getEngine().capabilities.systemServices
    ? useNativeCapture
    : (h: CaptureHost) => demoCapture()(h.pushNotification);
  return useBackend(host);
}
