/** The first-boot Wi-Fi page: reads `nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY dev wifi list`. */

export interface WifiNetwork {
  ssid: string;
  /** 0 to 100. */
  signal: number;
  /** Needs a password. */
  secured: boolean;
  connected: boolean;
}

/** Splits an nmcli terse line: `:` separates, `\:` and `\\` are literal. */
export function splitTerse(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === "\\" && i + 1 < line.length) cur += line[++i];
    else if (c === ":") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

/** Networks by name (hidden ones left out), the strongest first; one row per name. */
export function parseWifiScan(text: string): WifiNetwork[] {
  const byName = new Map<string, WifiNetwork>();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const [inUse = "", ssid = "", signal = "0", security = ""] = splitTerse(line);
    if (!ssid) continue;
    const next: WifiNetwork = {
      ssid,
      signal: Math.max(0, Math.min(100, Number(signal) || 0)),
      secured: security.trim() !== "" && security.trim() !== "--",
      connected: inUse.trim() === "*",
    };
    const known = byName.get(ssid);
    if (!known || next.connected || (!known.connected && next.signal > known.signal)) byName.set(ssid, next);
  }
  return [...byName.values()].sort((a, b) => Number(b.connected) - Number(a.connected) || b.signal - a.signal);
}

/** WPA passwords are 8 to 63 characters (or 64 hex digits). */
export function checkWifiPassword(password: string): boolean {
  return (password.length >= 8 && password.length <= 63) || /^[0-9a-fA-F]{64}$/.test(password);
}
