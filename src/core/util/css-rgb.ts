/** Reads the CSS colours web pages declare: `#rgb`, `#rrggbb`, `rgb()`, `rgba()` with commas. */
export interface CssRgb {
  r: number;
  g: number;
  b: number;
  alpha: number;
}

export function parseCssRgb(cssColor: string): CssRgb | null {
  const raw = cssColor.trim();
  const short = /^#([\da-f])([\da-f])([\da-f])$/i.exec(raw);
  const long = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(raw);
  if (short || long) {
    const [r = 0, g = 0, b = 0] = (long ?? short ?? [])
      .slice(1)
      .map((digits) => Number.parseInt(digits.length === 1 ? digits + digits : digits, 16));
    return { r, g, b, alpha: 1 };
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(raw);
  if (!rgb) return null;
  const [r = 0, g = 0, b = 0] = rgb.slice(1, 4).map((value) => Math.min(255, Number.parseInt(value, 10)));
  return { r, g, b, alpha: rgb[4] === undefined ? 1 : Number.parseFloat(rgb[4]) };
}
