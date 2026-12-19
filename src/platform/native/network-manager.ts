import type { Processes } from "@domicile-desktop/sdk/desktop/processes";

/** Wired connections and VPNs, through NetworkManager's `nmcli`. Wi-Fi has its own library. */

type Host = { processes: Pick<Processes, "run"> };

export interface WiredDevice {
  name: string;
  connected: boolean;
  /** A cable is plugged in, and NetworkManager looks after the port. */
  available: boolean;
  connection: string;
  address?: string;
  gateway?: string;
  speed?: string;
  dns: string[];
}

export interface VpnConnection {
  id: string;
  name: string;
  active: boolean;
}

export interface NetworkState {
  wired: WiredDevice[];
  vpns: VpnConnection[];
}

/** One line of `nmcli -t`: fields split on ":", with `\:` and `\\` inside them. */
export function nmcliFields(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\" && i + 1 < line.length) field += line[++i];
    else if (line[i] === ":") {
      fields.push(field);
      field = "";
    } else field += line[i];
  }
  return [...fields, field];
}

async function nmcli(host: Host, ...args: string[]): Promise<{ ok: boolean; out: string; error: string }> {
  try {
    const res = await host.processes.run(["nmcli", ...args], { env: { LC_ALL: "C.UTF-8" } });
    return res.match({
      Ok: (ran) => ({ ok: ran.code === 0, out: ran.stdout, error: ran.stderr.trim() }),
      Err: (e) => ({ ok: false, out: "", error: String(e) }),
    });
  } catch (e) {
    return { ok: false, out: "", error: String(e) };
  }
}

const lines = (out: string) => out.split("\n").filter(Boolean).map(nmcliFields);

/** `null` where there is no NetworkManager. */
export async function readNetworkState(host: Host): Promise<NetworkState | null> {
  const devices = await nmcli(host, "-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device");
  if (!devices.ok) return null;
  const wired = await Promise.all(
    lines(devices.out)
      .filter(([, type]) => type === "ethernet")
      .map(async ([name = "", , state = "", connection = ""]): Promise<WiredDevice> => {
        const connected = state.startsWith("connected");
        const device: WiredDevice = {
          name,
          connected,
          available: state !== "unavailable" && state !== "unmanaged",
          connection,
          dns: [],
        };
        if (!connected) return device;
        const shown = await nmcli(
          host,
          "-t",
          "-f",
          "IP4.ADDRESS,IP4.GATEWAY,IP4.DNS,CAPABILITIES.SPEED",
          "device",
          "show",
          name,
        );
        for (const [key = "", value = ""] of lines(shown.out)) {
          if (key.startsWith("IP4.ADDRESS")) device.address ??= value.split("/")[0];
          else if (key.startsWith("IP4.GATEWAY") && value) device.gateway = value;
          else if (key.startsWith("IP4.DNS")) device.dns.push(value);
          else if (key.startsWith("CAPABILITIES.SPEED") && value && value !== "unknown") {
            device.speed = value;
          }
        }
        return device;
      }),
  );
  const connections = await nmcli(host, "-t", "-f", "NAME,UUID,TYPE,ACTIVE", "connection", "show");
  const vpns = lines(connections.out)
    .filter(([, , type]) => type === "vpn" || type === "wireguard")
    .map(([name = "", id = "", , active]) => ({ id, name, active: active === "yes" }));
  return { wired, vpns };
}

/** Disconnected by hand, a port stays so until it is connected again. */
export const setWiredActive = (host: Host, name: string, active: boolean) =>
  nmcli(host, "device", active ? "connect" : "disconnect", name);

export const setVpnActive = (host: Host, id: string, active: boolean) =>
  nmcli(host, "connection", active ? "up" : "down", "uuid", id);

/** Adds an OpenVPN (`.ovpn`) or WireGuard (`.conf`) file. */
export const importVpn = (host: Host, path: string) =>
  nmcli(host, "connection", "import", "type", path.endsWith(".conf") ? "wireguard" : "openvpn", "file", path);
