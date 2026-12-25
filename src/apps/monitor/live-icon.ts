/**
 * Monitor's Dock icon while it runs: its own icon (`piloti-monitor.svg`: the
 * dark tile, the blue line, the white dot) with the line drawn from the real
 * CPU history, drawn as the CPU widget draws it: a thin line in the accent
 * colour over a light fill of it.
 */

const X0 = 4;
const X1 = 60;
/** Where 0 % and 100 % are drawn. */
const Y_IDLE = 58;
const Y_FULL = 18;

const num = (n: number) => n.toFixed(1);

/** `accent` is any CSS colour; the desktop's accent by default (the icon's own blue). */
export function cpuLiveIcon(history: readonly number[], accent = "#8bbcf6"): string {
  const level = (cpu: number) => Math.min(100, Math.max(0, cpu));
  const points = history.map((cpu, i) => {
    const x = history.length > 1 ? X0 + ((X1 - X0) * i) / (history.length - 1) : X1;
    return [x, Y_IDLE - ((Y_IDLE - Y_FULL) * level(cpu)) / 100] as const;
  });
  const now = history.length ? level(history[history.length - 1]!) : 0;
  const line = points.map(([x, y], i) => `${i ? "L" : "M"}${num(x)},${num(y)}`).join(" ");
  const area = points.length ? `${line} L${X1},${Y_IDLE} L${X0},${Y_IDLE} Z` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
<rect opacity="0.2" width="56" height="56" x="4" y="5" rx="4.2"/>
<rect fill="#363358" width="56" height="56" x="4" y="4" rx="4.2"/>
<path fill="#fff" opacity="0.2" d="M8.2 4C5.9 4 4 5.9 4 8.2v1C4 6.9 5.9 5 8.2 5h47.6C58.1 5 60 6.9 60 9.2v-1C60 5.9 58.1 4 55.8 4z"/>
<clipPath id="t"><rect width="56" height="56" x="4" y="4" rx="4.2"/></clipPath>
<g clip-path="url(#t)">
<path fill="${accent}" opacity="0.25" d="${area}"/>
<path fill="none" stroke="${accent}" stroke-width="1.75" stroke-linejoin="round" d="${line}"/>
</g>
<text x="12" y="25" font-family="sans-serif" font-size="14" fill="#fff" opacity="0.6">${Math.round(now)}<tspan font-size="9" dx="1">%</tspan></text>
</svg>`;
}
