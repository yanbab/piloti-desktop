import { Bus } from "@domicile-desktop/sdk/system";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";

/**
 * The file chooser of `xdg-desktop-portal`, as any application asks for it:
 * `FileChooser.OpenFile`, then the `Response` signal of the request. Domicile's
 * shell draws the dialog. Resolves with the chosen paths, or `null` when the
 * user cancels or there is no portal.
 */
const PORTAL = "org.freedesktop.portal.Desktop";
const PATH = "/org/freedesktop/portal/desktop";

/** Variants travel as `{ signature, value }`. */
function unwrap(value: unknown): unknown {
  return value && typeof value === "object" && "value" in value && "signature" in value
    ? (value as { value: unknown }).value
    : value;
}

export function urisToPaths(uris: unknown): string[] {
  const list = unwrap(uris);
  if (!Array.isArray(list)) return [];
  return list.flatMap((uri) => {
    if (typeof uri !== "string" || !uri.startsWith("file://")) return [];
    try {
      return [decodeURIComponent(uri.slice("file://".length))];
    } catch {
      return [];
    }
  });
}

let counter = 0;

export async function chooseFilesWithPortal(
  dbus: Pick<Dbus, "call" | "match">,
  options: { title: string; multiple?: boolean; directory?: boolean },
): Promise<string[] | null> {
  const token = `piloti${Date.now().toString(36)}${counter++}`;
  const listening = (
    await dbus.match({ bus: Bus.Session, interface: "org.freedesktop.portal.Request", member: "Response" })
  ).match({ Ok: (l) => l, Err: () => null });
  if (!listening) return null;
  try {
    // The answer can come before the call returns: keep every Response, pick ours.
    const responses = new Map<string, { code: unknown; results: unknown }>();
    let handle = "";
    const waiter: { wake?: () => void } = {};
    void (async () => {
      const reader = listening.items.getReader();
      for (;;) {
        const next = await reader.read();
        if (next.done) return;
        const signal = "item" in next.value ? next.value.item : undefined;
        if (signal) responses.set(signal.path, { code: signal.body[0], results: signal.body[1] });
        waiter.wake?.();
      }
    })();

    const reply = await dbus.call({
      bus: Bus.Session,
      destination: PORTAL,
      path: PATH,
      interface: "org.freedesktop.portal.FileChooser",
      member: "OpenFile",
      signature: "ssa{sv}",
      body: [
        "",
        options.title,
        {
          handle_token: { signature: "s", value: token },
          multiple: { signature: "b", value: Boolean(options.multiple) },
          directory: { signature: "b", value: Boolean(options.directory) },
        },
      ],
    });
    const body = reply.match({ Ok: (b) => b.body, Err: () => null });
    if (!body || typeof body[0] !== "string") return null;
    handle = body[0];

    while (!responses.has(handle)) await new Promise<void>((resolve) => (waiter.wake = resolve));
    const { code, results } = responses.get(handle)!;
    if (code !== 0) return null;
    const uris = results && typeof results === "object" ? (results as Record<string, unknown>).uris : undefined;
    const paths = urisToPaths(uris);
    return paths.length > 0 ? paths : null;
  } finally {
    listening.stop();
  }
}
