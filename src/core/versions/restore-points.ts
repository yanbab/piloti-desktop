/** The system restore points `piloti-snapshot` keeps (Btrfs), as Settings shows them. */
export type RestorePointKind = "pre-update" | "pre-rollback" | "manual";

export interface RestorePoint {
  id: number;
  kind: RestorePointKind;
  /** An update that did not finish leaves its point "pending" or "failed". */
  status: "ok" | "pending" | "failed";
  timeMs: number;
  description: string;
}

export interface ProtectionStatus {
  enabled: boolean;
  availBytes: number;
  sizeBytes: number;
}

/** `piloti-snapshot list root --json`. Anything unreadable gives no points. */
export function parseRestorePoints(json: string | null): RestorePoint[] {
  let data: unknown;
  try {
    data = JSON.parse(json ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const points: RestorePoint[] = [];
  for (const item of data as Record<string, unknown>[]) {
    const kind = item.kind;
    if (kind !== "pre-update" && kind !== "pre-rollback" && kind !== "manual") continue;
    if (typeof item.id !== "number" || typeof item.time !== "number") continue;
    const status = item.status === "pending" || item.status === "failed" ? item.status : "ok";
    points.push({ id: item.id, kind, status, timeMs: item.time * 1000, description: typeof item.desc === "string" ? item.desc : "" });
  }
  return points.sort((a, b) => b.id - a.id);
}

/** `piloti-snapshot status --json`. */
export function parseProtectionStatus(json: string | null): ProtectionStatus {
  try {
    const data = JSON.parse(json ?? "") as Record<string, unknown>;
    return {
      enabled: data.enabled === true,
      availBytes: typeof data.availBytes === "number" ? data.availBytes : 0,
      sizeBytes: typeof data.sizeBytes === "number" ? data.sizeBytes : 0,
    };
  } catch {
    return { enabled: false, availBytes: 0, sizeBytes: 0 };
  }
}
