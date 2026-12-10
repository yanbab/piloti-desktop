/**
 * On Domicile one double click can arrive as two `dblclick` events, a few
 * milliseconds apart: a toggle would undo itself. Wraps `action` to drop the second.
 */
export function oncePerDoubleClick<A extends unknown[]>(action: (...args: A) => void): (...args: A) => void {
  let last = -Infinity;
  return (...args) => {
    const now = performance.now();
    if (now - last < 300) return;
    last = now;
    action(...args);
  };
}
