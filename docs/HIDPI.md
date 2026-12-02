# HiDPI (retina) support

Status: not supported by the shell yet.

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
