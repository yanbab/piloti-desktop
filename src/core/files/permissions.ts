/** Unix permission bits, as the Permissions card shows them. */
export type PermissionClass = "owner" | "group" | "others";
export type PermissionBit = "read" | "write" | "execute";

const SHIFT: Record<PermissionClass, number> = { owner: 6, group: 3, others: 0 };
const BIT: Record<PermissionBit, number> = { read: 4, write: 2, execute: 1 };

export function hasPermission(mode: number, who: PermissionClass, bit: PermissionBit): boolean {
  return ((mode >> SHIFT[who]) & BIT[bit]) !== 0;
}

export function withPermission(mode: number, who: PermissionClass, bit: PermissionBit, on: boolean): number {
  const mask = BIT[bit] << SHIFT[who];
  return on ? mode | mask : mode & ~mask;
}

/** "rwxr-xr-x". */
export function modeString(mode: number): string {
  return (["owner", "group", "others"] as const)
    .map(
      (who) =>
        `${hasPermission(mode, who, "read") ? "r" : "-"}${hasPermission(mode, who, "write") ? "w" : "-"}${hasPermission(mode, who, "execute") ? "x" : "-"}`,
    )
    .join("");
}

/**
 * A `chmod` mode such as "u=rwX,g=rX,o=rX": `X` gives a file the execute bit
 * only where it already has one (folders always), so a recursive change keeps
 * plain files from becoming programs.
 */
export function recursiveChmodSpec(mode: number): string {
  const part = (letter: string, who: PermissionClass) =>
    `${letter}=${hasPermission(mode, who, "read") ? "r" : ""}${hasPermission(mode, who, "write") ? "w" : ""}${hasPermission(mode, who, "execute") ? "X" : ""}`;
  return [part("u", "owner"), part("g", "group"), part("o", "others")].join(",");
}

/**
 * The fields of `stat -L -c '%f|%u|%g|%U|%G|%X|%Y|%W'` (mode in hex), or `null`
 * if the line is not one. Dates come in seconds; 0 or less means unknown.
 */
export function parseStatLine(line: string, userId: number) {
  const parts = line.trim().split("|");
  if (parts.length !== 8) return null;
  const raw = Number.parseInt(parts[0], 16);
  const uid = Number(parts[1]);
  if (!Number.isFinite(raw) || !Number.isFinite(uid)) return null;
  const ms = (value: string) => {
    const seconds = Number(value);
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined;
  };
  return {
    mode: raw & 0o7777,
    owner: parts[3],
    group: parts[4],
    ownedByUser: uid === userId,
    accessedMs: ms(parts[5]),
    modifiedMs: ms(parts[6]),
    createdMs: ms(parts[7]),
  };
}

/**
 * The lines of `find -printf '%A@|%B@|%f\n'`: opened and created dates (seconds,
 * with decimals; 0 or empty when unknown), then the name.
 */
export function parseEntryDates(output: string): Record<string, { accessedMs?: number; createdMs?: number }> {
  const dates: Record<string, { accessedMs?: number; createdMs?: number }> = {};
  const ms = (value: string) => {
    const seconds = Number(value);
    return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : undefined;
  };
  for (const line of output.split("\n")) {
    const first = line.indexOf("|");
    const second = line.indexOf("|", first + 1);
    if (first < 0 || second < 0) continue;
    dates[line.slice(second + 1)] = {
      accessedMs: ms(line.slice(0, first)),
      createdMs: ms(line.slice(first + 1, second)),
    };
  }
  return dates;
}
