import {
  findDisplayManagerSpec,
  KNOWN_DISPLAY_MANAGERS,
  parseDisplayManagerProbe,
  type DisplayManagerOption,
  type DisplayManagerState,
} from "@/core/system/display-managers";
import { getEngine } from "@/core/ports/engine";
import type { Piloti } from "@/platform/shared/piloti";

let demoCurrentId: string | null = "greetd";

function buildProbeScript(): string {
  const checks = KNOWN_DISPLAY_MANAGERS.map((spec) => {
    const unitChecks = spec.units
      .map(
        (u) =>
          `[ -z "$unit" ] && { [ -f "/usr/lib/systemd/system/${u}" ] || [ -f "/lib/systemd/system/${u}" ] || [ -f "/etc/systemd/system/${u}" ] || systemctl list-unit-files "${u}" 2>/dev/null | grep -q "^${u}"; } && unit="${u}"`,
      )
      .join("\n");
    const binChecks = spec.binaries
      .map((b) => `[ -z "$bin" ] && [ -x "${b}" ] && bin="${b}"`)
      .join("\n");
    return `
unit=; bin=
${unitChecks}
${binChecks}
[ -n "$unit" ] && [ -n "$bin" ] && printf 'dm.${spec.id}=%s:%s\\n' "$unit" "$bin"
`;
  }).join("\n");

  return `
symlink=
if [ -L /etc/systemd/system/display-manager.service ] || [ -e /etc/systemd/system/display-manager.service ]; then
  symlink=$(readlink -f /etc/systemd/system/display-manager.service 2>/dev/null || true)
fi
if [ -z "$symlink" ] && command -v systemctl >/dev/null 2>&1; then
  symlink=$(systemctl show -p Id --value display-manager.service 2>/dev/null || true)
fi
default=
if [ -r /etc/X11/default-display-manager ]; then
  default=$(head -n1 /etc/X11/default-display-manager 2>/dev/null || true)
fi
printf 'symlink=%s\\ndefault=%s\\n' "$symlink" "$default"
${checks}
`;
}

/** Probes installed Debian display managers and which one is currently configured. */
export async function readDisplayManagerState(
  piloti: Pick<Piloti, "processes">,
): Promise<DisplayManagerState> {
  if (!getEngine().capabilities.systemServices) {
    const installed: DisplayManagerOption[] = KNOWN_DISPLAY_MANAGERS.filter(
      (spec) => spec.demoInstalled,
    ).map((spec) => ({
      id: spec.id,
      label: spec.label,
      ...(spec.subtitle ? { subtitle: spec.subtitle } : {}),
      unit: spec.units[0] ?? "",
      binary: spec.binaries[0] ?? "",
    }));
    return { installed, currentId: demoCurrentId };
  }

  const res = await piloti.processes.run(["sh", "-c", buildProbeScript()]);
  return res.match({
    Ok: (ran) => parseDisplayManagerProbe(ran.stdout ?? ""),
    Err: () => ({ installed: [], currentId: null }),
  });
}

/**
 * Switches the system's display manager for the next boot via `pkexec` +
 * `/usr/libexec/piloti-desktop/set-display-manager`. Returns an error message or `null`.
 */
export async function setDisplayManager(
  piloti: Pick<Piloti, "processes">,
  option: DisplayManagerOption,
): Promise<string | null> {
  if (!getEngine().capabilities.systemServices) {
    demoCurrentId = option.id;
    return null;
  }

  const spec = findDisplayManagerSpec(option.id);
  const argv = [
    "pkexec",
    "/usr/libexec/piloti-desktop/set-display-manager",
    option.unit,
    option.binary,
    ...(spec?.debconfPackage ? [spec.debconfPackage] : []),
  ];
  const res = await piloti.processes.run(argv);
  return res.match({
    Ok: (ran) => {
      if (ran.code === 0) return null;
      return (ran.stderr || ran.stdout || `Exited with code ${ran.code}`).trim();
    },
    Err: (err) => err.message || "Could not change display manager.",
  });
}

