/**
 * Monitor's Dock icon while it runs: its own icon (`piloti-monitor.svg`: the
 * dark tile, the blue line, the white dot) with the line drawn from the real
 * CPU history and the dot at the current value.
 */

const X0 = 4;
const X1 = 60;
/** Where 0 % and 100 % are drawn. */
const Y_IDLE = 60;
const Y_FULL = 18;

const num = (n: number) => n.toFixed(1);

export function cpuLiveIcon(history: readonly number[]): string {
  const level = (cpu: number) => Math.min(100, Math.max(0, cpu));
  const points = history.map((cpu, i) => {
    const x = history.length > 1 ? X0 + ((X1 - X0) * i) / (history.length - 1) : X1;
    return [x, Y_IDLE - ((Y_IDLE - Y_FULL) * level(cpu)) / 100] as const;
  });
  const now = history.length ? level(history[history.length - 1]!) : 0;
  const [lastX, lastY] = points[points.length - 1] ?? [X1, Y_IDLE];
  // The dot stays inside the tile at the end of the line.
  const dotX = Math.min(lastX, X1 - 5);
  const line = points.map(([x, y], i) => `${i ? "L" : "M"}${num(x)},${num(y)}`).join(" ");
  const area = points.length ? `${line} L${X1},${Y_IDLE} L${X0},${Y_IDLE} Z` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
<rect opacity="0.2" width="56" height="56" x="4" y="5" rx="4.2"/>
<rect fill="#363358" width="56" height="56" x="4" y="4" rx="4.2"/>
<path fill="#fff" opacity="0.2" d="M8.2 4C5.9 4 4 5.9 4 8.2v1C4 6.9 5.9 5 8.2 5h47.6C58.1 5 60 6.9 60 9.2v-1C60 5.9 58.1 4 55.8 4z"/>
<clipPath id="t"><rect width="56" height="56" x="4" y="4" rx="4.2"/></clipPath>
<g clip-path="url(#t)">
<path fill="#8bbcf6" opacity="0.22" d="${area}"/>
<path opacity="0.25" fill="none" stroke="#000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="${line}" transform="translate(0,1)"/>
<path fill="none" stroke="#8bbcf6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="${line}"/>
<circle opacity="0.25" cx="${num(dotX)}" cy="${num(lastY + 1)}" r="4"/>
<circle fill="#fff" cx="${num(dotX)}" cy="${num(lastY)}" r="4"/>
</g>
<text x="12" y="25" font-family="sans-serif" font-size="14" fill="#fff" opacity="0.6">${Math.round(now)}<tspan font-size="9" dx="1">%</tspan></text>
</svg>`;
}
