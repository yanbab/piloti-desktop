/**
 * The demo's hardware: the browser's battery when it reports one, and the
 * simulated USB drive. Everything else is simulated by the settings themselves, so there is nothing to drive.
 */
import { SIMULATED_USB_LABEL, SIMULATED_USB_PATH } from "@/core/ports/demo-usb";
import type { DriveInfo, Hardware } from "@/core/ports/hardware";
import { webDemoUsb } from "./usb-drive";
import { subscribeWebBattery } from "./web-battery";

const nothing = async () => undefined;
const never = () => () => undefined;

const demoDrives = (): DriveInfo[] =>
  webDemoUsb.mounted()
    ? [{ id: "demo-usb", label: SIMULATED_USB_LABEL, kind: "usb", mountPath: SIMULATED_USB_PATH }]
    : [];

export const webHardware: Hardware = {
  battery: {
    read: async () => null,
    watch: (_piloti, onChange) => subscribeWebBattery(onChange),
  },
  audio: { watch: never, levels: never, set: nothing, setDefaultSink: nothing, setStream: nothing },
  brightness: { watch: never, set: nothing },
  powerProfile: { watch: never, set: nothing },
  wifi: { watch: never, setEnabled: nothing, scan: nothing, connect: async () => "connected" },
  bluetooth: { watch: never, setPowered: nothing, setConnected: async () => true },
  drives: {
    watch: (_piloti, onChange) => {
      onChange(demoDrives());
      return webDemoUsb.subscribe(() => onChange(demoDrives()));
    },
    mount: async () => SIMULATED_USB_PATH,
    // As long as a real one takes to write what is left.
    eject: async () => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      webDemoUsb.unmount();
    },
  },
  media: { watch: never, control: nothing },
};
