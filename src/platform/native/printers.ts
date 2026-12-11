/**
 * Printers through CUPS. Members of `lpadmin` (Debian's first user) add and
 * remove them without a password; the default printer is the user's own.
 */
import type { Processes } from "@domicile-desktop/sdk/desktop/processes";

type Host = { processes: Pick<Processes, "run"> };

export interface Printer {
  name: string;
  state: "ready" | "printing" | "paused";
  isDefault: boolean;
  jobs: number;
}

export interface FoundPrinter {
  uri: string;
  label: string;
  model: string;
}

export type PrinterResult = { ok: boolean; error: string };

// `lpadmin` and `lpinfo` are in `sbin`, which a user's PATH leaves out.
const sh = async (host: Host, script: string, ...args: string[]): Promise<PrinterResult & { out: string }> => {
  try {
    const res = await host.processes.run(["sh", "-c", `PATH=$PATH:/usr/sbin; ${script}`, "sh", ...args], {
      env: { LC_ALL: "C.UTF-8" },
    });
    return res.match({
      Ok: (ran) => ({ ok: ran.code === 0, out: ran.stdout, error: ran.stderr.trim() }),
      Err: (error) => ({ ok: false, out: "", error: String(error) }),
    });
  } catch (error) {
    return { ok: false, out: "", error: String(error) };
  }
};

/** `lpstat -p`, `-d` and `-o` together. */
export function parsePrinters(printers: string, defaults: string, jobs: string): Printer[] {
  const chosen = /destination:\s*(\S+)/.exec(defaults)?.[1];
  const queued = jobs.split("\n").map((line) => /^(.+)-\d+\s/.exec(line)?.[1]);
  return [...printers.matchAll(/^printer (\S+) (.*)$/gm)].map(([, name, rest]) => ({
    name: name!,
    state: /disabled/.test(rest!) ? "paused" : /now printing/.test(rest!) ? "printing" : "ready",
    isDefault: name === chosen,
    jobs: queued.filter((printer) => printer === name).length,
  }));
}

/** The `Device:` blocks of `lpinfo -l -v`, once per printer name. */
export function parseFoundPrinters(text: string): FoundPrinter[] {
  const found = new Map<string, FoundPrinter>();
  for (const block of text.split(/^Device: /m).slice(1)) {
    const field = (key: string) => new RegExp(`${key} = (.*)$`, "m").exec(block)?.[1]?.trim() ?? "";
    const uri = field("uri");
    // A bare scheme ("ipp") is a backend, not a printer.
    if (!uri.includes("://")) continue;
    const model = field("make-and-model").replace(/^Unknown$/, "");
    const label = field("info") || model || uri;
    // The encrypted IPP address wins when a printer announces several.
    if (!found.has(label) || uri.includes("._ipps._tcp")) found.set(label, { uri, label, model });
  }
  return [...found.values()];
}

/** A queue name CUPS accepts. */
export const queueName = (label: string): string =>
  label.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) ||
  "Printer";

/** What was typed (an IP address, a host name or a whole address) as a device address. */
export const printerAddress = (typed: string): string =>
  typed.includes("://") ? typed.trim() : `ipp://${typed.trim()}/ipp/print`;

/** The printers set up, or `null` without CUPS. */
export async function listPrinters(host: Host): Promise<Printer[] | null> {
  const installed = await sh(host, "command -v lpstat >/dev/null && command -v lpadmin >/dev/null");
  if (!installed.ok) return null;
  const [printers, defaults, jobs] = await Promise.all(
    ["lpstat -p", "lpstat -d", "lpstat -o"].map((command) => sh(host, command)),
  );
  return parsePrinters(printers!.out, defaults!.out, jobs!.out);
}

/** Printers on the network and on USB that answer now. */
export async function findPrinters(host: Host): Promise<FoundPrinter[]> {
  return parseFoundPrinters((await sh(host, "timeout 20 lpinfo -l --include-schemes dnssd,usb -v")).out);
}

// Driverless first (any recent printer); else the system's driver for the model.
const ADD = `
lpadmin -p "$1" -D "$3" -E -v "$2" -m everywhere && exit 0
[ -n "$4" ] || exit 1
driver=$(lpinfo --make-and-model "$4" -m | head -n 1 | cut -d " " -f 1)
[ -n "$driver" ] && lpadmin -p "$1" -D "$3" -E -v "$2" -m "$driver"`;

export async function addPrinter(host: Host, printer: FoundPrinter): Promise<PrinterResult> {
  const name = queueName(printer.label);
  const added = await sh(host, ADD, name, printer.uri, printer.label, printer.model);
  if (!added.ok) return added;
  // The first printer becomes the default one.
  await sh(host, 'lpstat -d | grep -q ":" || lpoptions -d "$1"', name);
  return added;
}

export const removePrinter = (host: Host, name: string): Promise<PrinterResult> => sh(host, 'lpadmin -x "$1"', name);
export const setDefaultPrinter = (host: Host, name: string): Promise<PrinterResult> => sh(host, 'lpoptions -d "$1"', name);
export const resumePrinter = (host: Host, name: string): Promise<PrinterResult> => sh(host, 'cupsenable "$1"', name);
export const cancelPrintJobs = (host: Host, name: string): Promise<PrinterResult> => sh(host, 'cancel -a "$1"', name);
export const printTestPage = (host: Host, name: string): Promise<PrinterResult> =>
  sh(host, 'lp -d "$1" /usr/share/cups/data/default-testpage.pdf', name);
