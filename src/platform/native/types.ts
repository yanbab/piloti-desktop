import type {
  GtkFontAntialiasing,
  GtkFontHinting,
  GtkFontRgbaOrder,
} from "@/core/config/desktop-settings";

export type { GtkFontAntialiasing, GtkFontHinting, GtkFontRgbaOrder };

/**
 * Environment variables injected when launching GNOME / GTK / XDG applications
 * under Domicile so portal/dconf integrations work cleanly.
 */
export const GNOME_SESSION_ENV: Record<string, string> = {
  XDG_CURRENT_DESKTOP: "GNOME",
  XDG_SESSION_DESKTOP: "gnome",
};

export const GNOME_ENV_PREFIX: readonly string[] = [
  "env",
  "XDG_CURRENT_DESKTOP=GNOME",
  "XDG_SESSION_DESKTOP=gnome",
];

export type {
  AudioSinkInfo,
  BatteryInfo,
  BluetoothDeviceInfo,
  MprisMediaInfo,
} from "@/core/ports/hardware";
