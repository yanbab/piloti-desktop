/** Window ids, most recently used first (Alt-Tab's order). */

/** `ids` used now: in front, the others as they were. The first of `ids` is the latest. */
export function mruRaise(mru: readonly string[], ...ids: string[]): string[] {
  return [...ids, ...mru.filter((id) => !ids.includes(id))];
}

export const mruForget = (mru: readonly string[], id: string): string[] => mru.filter((other) => other !== id);
