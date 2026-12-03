#!/bin/sh
# Regenerates the Piloti Plymouth theme images (needs ImageMagick, and
# rsvg-convert or python3 cairosvg to render the SVG logo).
#   sh scripts/generate-plymouth-theme.sh
# The theme is based on "bgrt" (Plymouth's two-step module with
# UseFirmwareBackground=true: the firmware logo stays on screen) and adds the
# Piloti logo and name as a watermark plus a spinner, on the Piloti dark blue.
set -eu
cd "$(dirname "$0")/.."
out=image/config/includes.chroot/usr/share/plymouth/themes/piloti
logo=data/files/usr/share/icons/hicolor/scalable/apps/piloti-desktop.svg
mkdir -p "$out"
rm -f "$out"/*.png

# Watermark: logo above the name, centred (placed near the bottom by the theme).
if command -v rsvg-convert >/dev/null 2>&1; then
  rsvg-convert -w 64 -h 64 -o /tmp/piloti-pl-logo.png "$logo"
else
  python3 -c 'import cairosvg,sys; cairosvg.svg2png(url=sys.argv[1], write_to=sys.argv[2], output_width=64, output_height=64)' "$logo" /tmp/piloti-pl-logo.png
fi
convert -background none -fill '#ffffff' -font DejaVu-Sans-Bold -pointsize 22 -kerning 3 \
  label:'Piloti Desktop' /tmp/piloti-pl-name.png
convert -background none /tmp/piloti-pl-logo.png /tmp/piloti-pl-name.png -gravity center \
  -append +repage -bordercolor none -border 6 +repage "$out/watermark.png"
rm -f /tmp/piloti-pl-logo.png /tmp/piloti-pl-name.png

# Spinner: 36 frames of a 270-degree arc rotating around a 48 px circle.
i=0
while [ $i -lt 36 ]; do
  a=$((i * 10))
  convert -size 48x48 xc:none -stroke '#78aeed' -strokewidth 4 -fill none \
    -draw "arc 6,6 42,42 $a,$((a + 270))" +repage "$out/$(printf 'throbber-%04d.png' $((i + 1)))"
  i=$((i + 1))
done

# Disk-encryption prompt (rarely shown): entry box, bullet and lock.
convert -size 300x36 xc:none -fill '#1c273b' -stroke '#78aeed' -strokewidth 1 \
  -draw 'roundrectangle 1,1 298,34 6,6' "$out/entry.png"
convert -size 12x12 xc:none -fill '#ffffff' -draw 'circle 6,6 6,1' "$out/bullet.png"
convert -size 32x32 xc:none -fill '#ffffff' -draw 'roundrectangle 6,14 26,28 3,3' \
  -fill none -stroke '#ffffff' -strokewidth 3 -draw 'arc 10,4 22,22 180,360' "$out/lock.png"
