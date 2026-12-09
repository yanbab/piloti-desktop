/**
 * The admin-password requests the polkit agent relays (see
 * `/usr/libexec/piloti-desktop/piloti-polkit-agent` for the protocol), as the
 * state the prompt shows. Plain TypeScript: the engine and the dialog sit around it.
 */

export interface PolkitRequest {
  id: string;
  action: string;
  message: string;
  icon: string;
  details: Record<string, string>;
  identities: string[];
  identity: string;
  /** What PAM asked last ("Password:"), `null` while waiting for it. */
  prompt: { text: string; echo: boolean } | null;
  /** A line from PAM, shown under the field. */
  note: string | null;
  /** The last try was refused. */
  retry: boolean;
}

export type PolkitEvent =
  | { type: "ready" }
  | {
      type: "begin";
      id: string;
      action: string;
      message: string;
      icon: string;
      details: Record<string, string>;
      identities: string[];
      identity: string;
    }
  | { type: "prompt"; id: string; text: string; echo: boolean }
  | { type: "info" | "error"; id: string; text: string }
  | { type: "retry"; id: string }
  | { type: "end"; id: string; ok: boolean };

/** One line of the agent's output, or `null` if it is not an event we know. */
export function parsePolkitEvent(line: string): PolkitEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const e = value as Record<string, unknown>;
  const str = (k: string) => (typeof e[k] === "string" ? (e[k] as string) : "");
  switch (e.type) {
    case "ready":
      return { type: "ready" };
    case "begin": {
      const identities = Array.isArray(e.identities) ? e.identities.filter((n): n is string => typeof n === "string") : [];
      const details: Record<string, string> = {};
      if (e.details && typeof e.details === "object") {
        for (const [k, v] of Object.entries(e.details)) if (typeof v === "string") details[k] = v;
      }
      if (!str("id") || identities.length === 0) return null;
      return {
        type: "begin",
        id: str("id"),
        action: str("action"),
        message: str("message"),
        icon: str("icon"),
        details,
        identities,
        identity: str("identity") || identities[0]!,
      };
    }
    case "prompt":
      return { type: "prompt", id: str("id"), text: str("text"), echo: e.echo === true };
    case "info":
    case "error":
      return { type: e.type, id: str("id"), text: str("text") };
    case "retry":
      return { type: "retry", id: str("id") };
    case "end":
      return { type: "end", id: str("id"), ok: e.ok === true };
    default:
      return null;
  }
}

/** The requests after an event; the oldest one is the one on screen. */
export function applyPolkitEvent(requests: readonly PolkitRequest[], event: PolkitEvent): PolkitRequest[] {
  if (event.type === "ready") return [...requests];
  if (event.type === "begin") {
    return [
      ...requests.filter((r) => r.id !== event.id),
      {
        id: event.id,
        action: event.action,
        message: event.message,
        icon: event.icon,
        details: event.details,
        identities: event.identities,
        identity: event.identity,
        prompt: null,
        note: null,
        retry: false,
      },
    ];
  }
  if (event.type === "end") return requests.filter((r) => r.id !== event.id);
  return requests.map((r) => {
    if (r.id !== event.id) return r;
    switch (event.type) {
      case "prompt":
        return { ...r, prompt: { text: event.text, echo: event.echo } };
      case "info":
      case "error":
        return { ...r, note: event.text };
      case "retry":
        return { ...r, prompt: null, retry: true };
    }
  });
}
