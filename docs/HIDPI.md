# HiDPI (retina) support

Status: no real support yet; waits for displays.setScale from Domicile.

## Removed workaround

A previous `--force-device-scale-factor` workaround (`display-scale` in
`org.piloti.desktop.system` / `settings.ini` and `PILOTI_SCALE`) was removed
because forcing Chromium's device scale factor under `ozone-platform=drm`
breaks DRM scanout/viewport on `vmwgfx` (cropped output and black screen).


## What exists

- Domicile reports a `scale` per display (`useDisplays()`); `DisplaysPane`
  shows only the resolution and cannot change the scale.
- `core/xdg/xdg-icon-theme.ts` reads `Scale=` and `ScaledDirectories`, but every
  caller uses `iconScale = 1`.
- Nothing else reads `devicePixelRatio` (only the browser demo).

## Open question for Domicile

Does the compositor apply `wl_output.scale` and `wp_fractional_scale_v1` /
`wp_viewporter`, and does it give the engine (Chromium) the matching device
scale factor? Unknown: its code is not in this repository. Test on a x2 and a
150% output.

## Plan

1. Integer x2: read the display scale, pass it as `iconScale`, add a 100% / 200%
   choice in Settings > Displays (about 1 day, needs the Domicile answer).
2. Fractional (125%, 150%): needs `fractional-scale-v1` in Domicile and sharp
   webviews and modules (3 to 5 days, depends on Domicile).
3. XWayland apps: compositor scaling (blurry) or `GDK_SCALE` / `QT_SCALE_FACTOR`
   at launch (about 1 day).

## Request for Domicile: `displays.setScale`

The shell can list displays with their `scale` but cannot change it
(`piloti.displays` has `list`, `addVirtual`, `setColorTemperature`). To offer a
100% / 200% choice in Settings > Displays we need from Domicile:

1. `displays.setScale(output: string, scale: number)` returning `Result<void, Error>`.
   Integer 1 and 2 first; fractional (1.25, 1.5, 1.75) later through
   `wp_fractional_scale_v1` + `wp_viewporter`.
2. A `change` event on `displays` when the scale changes (the shell already
   listens through `useDisplays()`).
3. Chromium device scale factor kept in step with the output scale, for the shell
   page, module webviews and browser windows, so SVG and text stay sharp.
4. Persistence of the choice per output name, restored at login.
5. Answer: does the compositor already apply `wl_output.scale`? What does it do
   for XWayland clients (scale up, or `xwayland` native scaling)?

## Icons

No change planned in `core/xdg/xdg-icon-theme.ts`: shell icons are SVG, which the
engine rasterises at the device pixel ratio, and the index deliberately skips
`@2x` directories (themes like Papirus symlink them to `@1x`). Passing a display
scale as `iconScale` would only matter for bitmap-only themes.
