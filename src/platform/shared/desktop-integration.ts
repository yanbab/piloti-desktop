/** GNOME settings, autostart and app modules as the contexts ask for them (`engine-native/`). */
export {
  readGnomeBackgroundBlob,
  listSystemWallpapers,
  applyTheme,
  runXdgAutostartOnce,
  ensurePolkitAgent,
  startPilotiPolkitAgent,
  openAppModule,
  sendToAppModule,
  tellModulesMoved,
} from "@/platform/native";
export type {
  GtkFontAntialiasing,
  GtkFontHinting,
  GtkFontRgbaOrder,
} from "@/platform/native";
