import * as React from "react";
import {
  GroupedForm,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
} from "@/ui/components/ui/grouped-form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/components/ui/select";
import { Switch } from "@/ui/components/ui/switch";
import { useWindowActions } from "@/ui/context/DesktopStateContext";
import { Button } from "@/ui/components/ui/button";
import { _ } from "@/core/util/i18n";

type Cameras = { id: string; label: string }[];

/** The webcams the engine sees; names come once the camera was allowed. */
async function listCameras(): Promise<Cameras> {
  const devices = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
  return devices
    .filter((device) => device.kind === "videoinput")
    .map((device, i) => ({ id: device.deviceId, label: device.label || `${_("Camera")} ${i + 1}` }));
}

export function WebcamPane() {
  const { launchApp } = useWindowActions();
  const video = React.useRef<HTMLVideoElement | null>(null);
  const [cameras, setCameras] = React.useState<Cameras>([]);
  const [deviceId, setDeviceId] = React.useState("");
  const [preview, setPreview] = React.useState(false);
  const [mirror, setMirror] = React.useState(true);
  const [error, setError] = React.useState("");
  const supported = Boolean(navigator.mediaDevices?.getUserMedia);

  React.useEffect(() => {
    if (!supported) return;
    const refresh = () => void listCameras().then(setCameras, () => setCameras([]));
    refresh();
    navigator.mediaDevices.addEventListener("devicechange", refresh);
    return () => navigator.mediaDevices.removeEventListener("devicechange", refresh);
  }, [supported]);

  // The camera runs only while the preview is on: the bar's indicator shows it.
  React.useEffect(() => {
    if (!preview || !supported) return;
    let stream: MediaStream | undefined;
    let stopped = false;
    const element = video.current;
    setError("");
    navigator.mediaDevices
      .getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId } } : true })
      .then((opened) => {
        if (stopped) return opened.getTracks().forEach((track) => track.stop());
        stream = opened;
        if (element) element.srcObject = opened;
        void listCameras().then(setCameras, () => undefined);
      })
      .catch(() => {
        if (stopped) return;
        setError(_("The camera could not be opened."));
        setPreview(false);
      });
    return () => {
      stopped = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (element) element.srcObject = null;
    };
  }, [preview, deviceId, supported]);

  const items = cameras.map((camera) => ({ value: camera.id, label: camera.label }));
  const selected = deviceId || cameras[0]?.id || "";

  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormGroup>
          {!supported || (cameras.length === 0 && !preview) ? (
            <GroupedFormRow>
              <GroupedFormRowLabel>
                <GroupedFormRowTitle>{supported ? _("No Camera Found") : _("The camera is not available.")}</GroupedFormRowTitle>
                {supported && <GroupedFormRowDescription>{_("Connect a webcam, or try the preview to allow the camera.")}</GroupedFormRowDescription>}
              </GroupedFormRowLabel>
              {supported && (
                <GroupedFormRowControl>
                  <Button variant="secondary" size="sm" onClick={() => setPreview(true)}>{_("Preview")}</Button>
                </GroupedFormRowControl>
              )}
            </GroupedFormRow>
          ) : (
            <>
              <GroupedFormRow>
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{_("Camera")}</GroupedFormRowTitle>
                </GroupedFormRowLabel>
                <GroupedFormRowControl>
                  <Select value={selected} items={items} onValueChange={(next) => next != null && setDeviceId(String(next))}>
                    <SelectTrigger aria-label={_("Camera")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {items.map((item) => (
                        <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </GroupedFormRowControl>
              </GroupedFormRow>
              <GroupedFormRow>
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{_("Preview")}</GroupedFormRowTitle>
                  <GroupedFormRowDescription>{error || _("The camera is on only while the preview is.")}</GroupedFormRowDescription>
                </GroupedFormRowLabel>
                <GroupedFormRowControl>
                  <Switch checked={preview} onCheckedChange={setPreview} aria-label={_("Preview")} />
                </GroupedFormRowControl>
              </GroupedFormRow>
              <GroupedFormRow>
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{_("Mirror the Preview")}</GroupedFormRowTitle>
                </GroupedFormRowLabel>
                <GroupedFormRowControl>
                  <Switch checked={mirror} onCheckedChange={setMirror} aria-label={_("Mirror the Preview")} />
                </GroupedFormRowControl>
              </GroupedFormRow>
            </>
          )}
        </GroupedFormGroup>
      </GroupedFormSection>

      {preview && (
        <GroupedFormSection>
          <div className="overflow-hidden" style={{ background: "black", borderRadius: "var(--radius-xl, 12px)" }}>
            <video ref={video} autoPlay muted playsInline className="aspect-video w-full object-cover" style={{ transform: mirror ? "scaleX(-1)" : undefined }} />
          </div>
        </GroupedFormSection>
      )}

      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Take a Photo or Video")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Button variant="secondary" size="sm" onClick={() => launchApp("selfies")}>{_("Open Selfies")}</Button>
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>
    </GroupedForm>
  );
}
