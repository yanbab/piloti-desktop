/**
 * RGBA pixels as a sixel image (DEC graphics): `ESC P q … ESC \`. Plain
 * TypeScript, so a terminal that draws sixel (xterm.js with the image addon,
 * foot, wezterm…) can show a picture from any text stream.
 * The palette is fixed (6×6×6 levels): small, quick, and good enough for a first look.
 */

const LEVELS = 6;
const COLORS = LEVELS ** 3;
const MAX_BYTES = 8 * 1024 * 1024;

export interface SixelOptions {
  /** Pixels showing through become this color (default white). */
  background?: [number, number, number];
}

/** `data` is `width * height * 4` bytes, RGBA. */
export function encodeSixel(data: Uint8ClampedArray | Uint8Array, width: number, height: number, options: SixelOptions = {}): string {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) throw new Error("sixel: bad image size");
  const [br, bg, bb] = options.background ?? [255, 255, 255];
  const step = 255 / (LEVELS - 1);

  // The palette index of each pixel.
  const index = new Uint16Array(width * height);
  for (let i = 0, p = 0; i < index.length; i++, p += 4) {
    const a = (data[p + 3] ?? 255) / 255;
    const r = Math.round((data[p] ?? 0) * a + br * (1 - a));
    const g = Math.round((data[p + 1] ?? 0) * a + bg * (1 - a));
    const b = Math.round((data[p + 2] ?? 0) * a + bb * (1 - a));
    index[i] = Math.round(r / step) * LEVELS * LEVELS + Math.round(g / step) * LEVELS + Math.round(b / step);
  }

  const used = new Uint8Array(COLORS);
  for (const c of index) used[c] = 1;
  // `P2=1`: no background paint for the pixels left unset.
  let out = "\x1bP0;1;0q" + `"1;1;${width};${height}`;
  for (let c = 0; c < COLORS; c++) {
    if (!used[c]) continue;
    const r = Math.floor(c / (LEVELS * LEVELS));
    const g = Math.floor(c / LEVELS) % LEVELS;
    const b = c % LEVELS;
    const pct = (v: number) => Math.round((v / (LEVELS - 1)) * 100);
    out += `#${c};2;${pct(r)};${pct(g)};${pct(b)}`;
  }

  const bits = new Uint8Array(width);
  for (let top = 0; top < height; top += 6) {
    const rows = Math.min(6, height - top);
    // The colors in this band.
    const present = new Set<number>();
    for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) present.add(index[(top + y) * width + x] ?? 0);
    let first = true;
    for (const color of present) {
      bits.fill(0);
      for (let y = 0; y < rows; y++) {
        const row = (top + y) * width;
        for (let x = 0; x < width; x++) if (index[row + x] === color) bits[x] = (bits[x] ?? 0) | (1 << y);
      }
      out += (first ? "" : "$") + `#${color}`;
      first = false;
      // Runs of one sixel are written `!n` when long.
      for (let x = 0; x < width; ) {
        const value = bits[x] ?? 0;
        let end = x + 1;
        while (end < width && bits[end] === value) end++;
        const char = String.fromCharCode(63 + value);
        const run = end - x;
        out += run > 3 ? `!${run}${char}` : char.repeat(run);
        x = end;
      }
    }
    out += "-";
    if (out.length > MAX_BYTES) throw new Error("sixel: the image is too large");
  }
  return `${out}\x1b\\`;
}

/** The size that fits `maxWidth × maxHeight`, ratio kept, never larger than the image. */
export function fitImage(width: number, height: number, maxWidth: number, maxHeight = Number.MAX_SAFE_INTEGER) {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
