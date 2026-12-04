import { getEngine } from "@/core/ports/engine";
import type { Piloti } from "@/platform/shared/piloti";

export interface SharingContext {
  hostname: string;
  username: string;
  publicDir: string;
}

export interface SharingProvider {
  id: string;
  title: string;
  description: string;
  installHint: string;
  aptPackage?: string;
  usesPublicDir?: boolean;
  demoInstalled?: boolean;
  /** Shell snippet that sets `inst` (0/1), `act` (0/1), and optional `backend`. */
  probeShell: string;
  command: (
    enabled: boolean,
    ctx: SharingContext,
    backend?: string,
  ) => { preShell?: string; argv: string[] };
  address: (ctx: SharingContext, backend?: string) => string | null;
}

export interface SharingServiceState {
  id: string;
  title: string;
  description: string;
  installHint: string;
  aptPackage?: string;
  usesPublicDir: boolean;
  installed: boolean;
  active: boolean;
  address: string | null;
  backend?: string;
}

export interface SharingState extends SharingContext {
  avahiActive: boolean;
  services: SharingServiceState[];
}

const USER_WEB_SERVICE = "piloti-web-share.service";
const WEB_PORT = 8000;

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Built-in sharing providers. To add a new sharing option in the Sharing pane,
 * append a single entry here.
 */
export const SHARING_PROVIDERS: readonly SharingProvider[] = [
  {
    id: "fileSharing",
    title: "File Sharing",
    description: "Share your Public folder with macOS and Windows (SMB).",
    installHint: "Install the samba package to enable SMB file sharing.",
    aptPackage: "samba",
    usesPublicDir: true,
    demoInstalled: false,
    probeShell: `
      if command -v smbd >/dev/null 2>&1 || systemctl list-unit-files smbd.service 2>/dev/null | grep -q '^smbd.service'; then
        inst=1
        systemctl is-active --quiet smbd 2>/dev/null && act=1
      fi
    `,
    command: (enabled, ctx) => {
      const pub = shellQuote(ctx.publicDir);
      return {
        preShell: enabled
          ? `mkdir -p ${pub} && (command -v net >/dev/null 2>&1 && net usershare add Public ${pub} "Public folder" everyone:F guest_ok=y 2>/dev/null || true)`
          : undefined,
        argv: ["pkexec", "systemctl", enabled ? "enable" : "disable", "--now", "smbd"],
      };
    },
    address: (ctx) => `smb://${ctx.hostname}.local/Public`,
  },
  {
    id: "webSharing",
    title: "Web Sharing",
    description: "Serve your Public folder over HTTP on the local network.",
    installHint: "Python 3 or Apache2 is required for HTTP sharing.",
    aptPackage: "apache2",
    usesPublicDir: true,
    demoInstalled: true,
    probeShell: `
      if command -v apache2 >/dev/null 2>&1 || systemctl list-unit-files apache2.service 2>/dev/null | grep -q '^apache2.service'; then
        inst=1; backend=apache
        systemctl is-active --quiet apache2 2>/dev/null && act=1
      elif command -v python3 >/dev/null 2>&1; then
        inst=1; backend=python
        systemctl --user is-active --quiet ${USER_WEB_SERVICE} 2>/dev/null && act=1
      fi
    `,
    command: (enabled, ctx, backend) => {
      const pub = shellQuote(ctx.publicDir);
      if (backend === "apache") {
        return enabled
          ? {
              preShell: `mkdir -p ${pub} && [ -e "$HOME/public_html" ] || ln -s ${pub} "$HOME/public_html" && chmod o+x "$HOME" && chmod -R o+rX ${pub}`,
              argv: [
                "pkexec",
                "sh",
                "-c",
                "a2enmod userdir >/dev/null 2>&1 || true; systemctl enable --now apache2",
              ],
            }
          : { argv: ["pkexec", "systemctl", "disable", "--now", "apache2"] };
      }
      if (!enabled) {
        return { argv: ["systemctl", "--user", "disable", "--now", USER_WEB_SERVICE] };
      }
      const unitBody = [
        "[Unit]",
        "Description=Piloti Web Sharing (Public folder)",
        "",
        "[Service]",
        `ExecStart=/usr/bin/python3 -m http.server ${WEB_PORT} --directory ${ctx.publicDir}`,
        "Restart=on-failure",
        "",
        "[Install]",
        "WantedBy=default.target",
      ].join("\\n");
      return {
        argv: [
          "sh",
          "-c",
          `mkdir -p ${pub} "$HOME/.config/systemd/user" && printf '%b\\n' ${shellQuote(unitBody)} > "$HOME/.config/systemd/user/${USER_WEB_SERVICE}" && systemctl --user daemon-reload && systemctl --user enable --now ${USER_WEB_SERVICE}`,
        ],
      };
    },
    address: (ctx, backend) =>
      backend === "apache"
        ? `http://${ctx.hostname}.local/~${ctx.username}/`
        : `http://${ctx.hostname}.local:${WEB_PORT}/`,
  },
  {
    id: "remoteLogin",
    title: "Remote Login",
    description: "Allow SSH terminal and SFTP file access to this computer.",
    installHint: "Install openssh-server to enable Remote Login.",
    aptPackage: "openssh-server",
    usesPublicDir: true,
    demoInstalled: true,
    probeShell: `
      if systemctl list-unit-files ssh.service 2>/dev/null | grep -q '^ssh.service' || command -v sshd >/dev/null 2>&1; then
        inst=1
        (systemctl is-active --quiet ssh 2>/dev/null || systemctl is-active --quiet sshd 2>/dev/null) && act=1
      fi
    `,
    command: (enabled) => {
      const action = enabled ? "enable --now" : "disable --now";
      return {
        argv: [
          "pkexec",
          "sh",
          "-c",
          `unit=ssh; systemctl list-unit-files ssh.service 2>/dev/null | grep -q '^ssh.service' || unit=sshd; systemctl ${action} "$unit"`,
        ],
      };
    },
    address: (ctx) =>
      `ssh ${ctx.username}@${ctx.hostname}.local  ·  sftp://${ctx.hostname}.local${ctx.publicDir}`,
  },
  {
    id: "printerSharing",
    title: "Printer Sharing",
    description: "Share local printers with other computers on the network.",
    installHint: "Install cups to enable Printer Sharing.",
    aptPackage: "cups",
    demoInstalled: false,
    probeShell: `
      if command -v cupsd >/dev/null 2>&1 || systemctl list-unit-files cups.service 2>/dev/null | grep -q '^cups.service'; then
        inst=1
        if systemctl is-active --quiet cups 2>/dev/null; then
          if command -v cupsctl >/dev/null 2>&1; then
            cupsctl 2>/dev/null | grep -q '^_share_printers=1' && act=1 || true
          else
            act=1
          fi
        fi
      fi
    `,
    command: (enabled) => ({
      argv: enabled
        ? [
            "pkexec",
            "sh",
            "-c",
            "systemctl enable --now cups && (command -v cupsctl >/dev/null 2>&1 && cupsctl --share-printers || true)",
          ]
        : [
            "pkexec",
            "sh",
            "-c",
            "command -v cupsctl >/dev/null 2>&1 && cupsctl --no-share-printers || true",
          ],
    }),
    address: (ctx) => `ipp://${ctx.hostname}.local:631/printers`,
  },
  {
    id: "mediaSharing",
    title: "Media Sharing",
    description: "Stream your media folders to DLNA/UPnP devices.",
    installHint: "Install rygel or minidlna to enable Media Sharing.",
    aptPackage: "rygel",
    demoInstalled: false,
    probeShell: `
      if command -v rygel >/dev/null 2>&1; then
        inst=1; backend=rygel
        systemctl --user is-active --quiet rygel 2>/dev/null && act=1
      elif command -v minidlnad >/dev/null 2>&1 || systemctl list-unit-files minidlna.service 2>/dev/null | grep -q '^minidlna.service'; then
        inst=1; backend=minidlna
        systemctl is-active --quiet minidlna 2>/dev/null && act=1
      fi
    `,
    command: (enabled, _ctx, backend) =>
      backend === "rygel"
        ? { argv: ["systemctl", "--user", enabled ? "enable" : "disable", "--now", "rygel"] }
        : { argv: ["pkexec", "systemctl", enabled ? "enable" : "disable", "--now", "minidlna"] },
    address: (ctx, backend) =>
      backend ? `${backend} (${ctx.hostname}.local)` : `${ctx.hostname}.local`,
  },
];

const demoContext: SharingContext = {
  hostname: "piloti",
  username: "user",
  publicDir: "/home/user/Public",
};
const demoActive: Record<string, boolean> = {};

function buildServiceState(
  provider: SharingProvider,
  ctx: SharingContext,
  installed: boolean,
  active: boolean,
  backend?: string,
): SharingServiceState {
  return {
    id: provider.id,
    title: provider.title,
    description: provider.description,
    installHint: provider.installHint,
    ...(provider.aptPackage ? { aptPackage: provider.aptPackage } : {}),
    usesPublicDir: Boolean(provider.usesPublicDir),
    installed,
    active,
    address: provider.address(ctx, backend),
    ...(backend ? { backend } : {}),
  };
}

async function runCommand(
  piloti: Pick<Piloti, "processes">,
  argv: readonly string[],
): Promise<{ ok: boolean; stdout: string; error: string }> {
  const res = await piloti.processes.run(argv);
  return res.match({
    Ok: (ran) => {
      if (ran.code === 0) {
        return { ok: true, stdout: ran.stdout ?? "", error: "" };
      }
      return {
        ok: false,
        stdout: ran.stdout ?? "",
        error: (ran.stderr || ran.stdout || `Exited with code ${ran.code}`).trim(),
      };
    },
    Err: (err) => ({ ok: false, stdout: "", error: err.message || "Command failed" }),
  });
}

/** Reads current local hostname, Public folder path, and sharing service states. */
export async function readSharingState(piloti: Pick<Piloti, "processes">): Promise<SharingState> {
  if (!getEngine().capabilities.systemServices) {
    const ctx = { ...demoContext };
    return {
      ...ctx,
      avahiActive: true,
      services: SHARING_PROVIDERS.map((p) =>
        buildServiceState(p, ctx, Boolean(p.demoInstalled), Boolean(demoActive[p.id])),
      ),
    };
  }

  const providerProbes = SHARING_PROVIDERS.map(
    (p) => `
inst=0; act=0; backend=
${p.probeShell}
printf 'svc.${p.id}=%s:%s:%s\\n' "$inst" "$act" "$backend"
`,
  ).join("\n");

  const probeScript = `
host=$(hostname -s 2>/dev/null || cat /etc/hostname 2>/dev/null || echo piloti)
user=$(id -un 2>/dev/null || echo "\${USER:-user}")
pub=$(xdg-user-dir PUBLICSHARE 2>/dev/null || true)
[ -n "$pub" ] && [ "$pub" != "$HOME" ] || pub="$HOME/Public"

avahi=0
systemctl is-active --quiet avahi-daemon 2>/dev/null && avahi=1

printf 'host=%s\\nuser=%s\\npub=%s\\navahi=%s\\n' "$host" "$user" "$pub" "$avahi"
${providerProbes}
`;

  const res = await runCommand(piloti, ["sh", "-c", probeScript]);
  const map = new Map<string, string>();
  for (const line of res.stdout.split("\n")) {
    const idx = line.indexOf("=");
    if (idx > 0) map.set(line.slice(0, idx), line.slice(idx + 1).trim());
  }

  const ctx: SharingContext = {
    hostname: map.get("host") || "piloti",
    username: map.get("user") || "user",
    publicDir: map.get("pub") || "/home/user/Public",
  };

  return {
    ...ctx,
    avahiActive: map.get("avahi") === "1",
    services: SHARING_PROVIDERS.map((provider) => {
      const [inst, act, backend] = (map.get(`svc.${provider.id}`) ?? "0:0").split(":");
      return buildServiceState(
        provider,
        ctx,
        inst === "1",
        act === "1",
        backend || undefined,
      );
    }),
  };
}

/** Toggles a sharing service on or off; returns any error message or null on success. */
export async function setSharingServiceEnabled(
  piloti: Pick<Piloti, "processes">,
  serviceId: string,
  enabled: boolean,
  state: SharingState,
): Promise<string | null> {
  if (!getEngine().capabilities.systemServices) {
    demoActive[serviceId] = enabled;
    return null;
  }

  const provider = SHARING_PROVIDERS.find((p) => p.id === serviceId);
  if (!provider) return `Unknown sharing service: ${serviceId}`;

  const svcState = state.services.find((s) => s.id === serviceId);
  const spec = provider.command(enabled, state, svcState?.backend);
  if (spec.preShell) {
    await runCommand(piloti, ["sh", "-c", spec.preShell]);
  }
  const res = await runCommand(piloti, spec.argv);
  return res.ok ? null : res.error;
}

/** Updates the system's local hostname (used by mDNS `<host>.local`). */
export async function setLocalHostname(
  piloti: Pick<Piloti, "processes">,
  rawHostname: string,
): Promise<string | null> {
  const cleaned = rawHostname
    .trim()
    .replace(/\.local$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleaned) return "Invalid hostname";

  if (!getEngine().capabilities.systemServices) {
    demoContext.hostname = cleaned;
    return null;
  }

  const res = await runCommand(piloti, [
    "pkexec",
    "sh",
    "-c",
    `hostnamectl set-hostname ${shellQuote(cleaned)} && (systemctl is-active --quiet avahi-daemon 2>/dev/null && systemctl restart avahi-daemon || true)`,
  ]);
  return res.ok ? null : res.error;
}
