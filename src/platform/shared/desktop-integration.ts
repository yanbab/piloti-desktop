/** GNOME settings, autostart and app modules as the contexts ask for them (`engine-native/`). */
export {
  readGnomeBackgroundBlob,
  listSystemWallpapers,
  syncGtkIconTheme,
  syncGtkTheme,
  syncGtkCursorTheme,
  syncQtStyle,
  syncColorScheme,
  runXdgAutostartOnce,
  ensurePolkitAgent,
  openAppModule,
  tellModulesMoved,
} from "@/platform/native";
export type {
  GtkFontAntialiasing,
  GtkFontHinting,
  GtkFontRgbaOrder,
} from "@/platform/native";
