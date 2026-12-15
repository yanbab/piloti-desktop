/**
 * The Debian source and its root helper, for real, with a fake apt-get:
 * `pkexec` is the only thing left out.
 */
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDebianSource, helperArgs, isSafeAction } from "@/core/packages/debian";
import type { PackageAction, PackageEntry, PackageHost, PackageProgress } from "@/core/ports/package-source";

const ROOT = path.resolve(import.meta.dir, "../..");
const HELPER = "/usr/libexec/piloti-desktop/piloti-packages";
const entry = (id: string, more: Partial<PackageEntry> = {}): PackageEntry => ({
  source: "debian", id, name: id, installed: false, kind: "other", ...more,
});

let dir: string;
let helper: string;
let apt: string;
let calls: string;

/** Logs its arguments, then does what `body` says: `$download` is set in the first pass. */
function fakeApt(body: string) {
  fs.writeFileSync(calls, "");
  fs.writeFileSync(
    apt,
    `#!/bin/bash
printf '%s\\n' "$*" >> '${calls}'
for a in "$@"; do case "$a" in APT::Status-Fd=*) fd="\${a#*=}";; --download-only) download=1;; esac; done
status() { printf '%s\\n' "$1" >&"$fd"; }
${body}
`,
    { mode: 0o755 },
  );
}
const asked = () => fs.readFileSync(calls, "utf8").trim().split("\n").filter(Boolean);

const ok = <T>(value: T) => ({ match: (m: { Ok: (v: T) => unknown }) => m.Ok(value) });
function host(spawned: string[][] = [], run: (argv: string[]) => { code: number; stdout?: string; stderr?: string } = () => ({ code: 0 })): PackageHost {
  return {
    files: {},
    processes: {
      run: async (argv: string[]) => ok({ stdout: "", stderr: "", ...run(argv) }),
      spawn: async (argv: string[]) => {
        spawned.push(argv);
        const real = argv[0] === "pkexec" && argv[1] === HELPER ? ["python3", "-I", helper, ...argv.slice(2)] : argv;
        const child = Bun.spawn(real, { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
        return ok({
          stdout: child.stdout,
          stderr: child.stderr,
          write: (text: string) => {
            child.stdin.write(text);
            void child.stdin.flush();
          },
          // Refused, as for a program that became root.
          kill: () => undefined,
          exited: child.exited.then((code) => ok({ code })),
        });
      },
    },
  } as unknown as PackageHost;
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-packages-"));
  helper = path.join(dir, "helper");
  apt = path.join(dir, "apt-get");
  calls = path.join(dir, "calls");
  const source = fs.readFileSync(path.join(ROOT, "rootfs", HELPER), "utf8");
  fs.writeFileSync(helper, source.replaceAll("/usr/bin/apt-get", apt));
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("the root helper", () => {
  it("downloads, then installs, and its progress is followed", async () => {
    fakeApt(`if [ "$download" ]; then status 'dlstatus:1:50:Retrieving file 1 of 1'; else status 'pmstatus:gimp:50:Unpacking gimp (amd64)'; fi; exit 0`);
    const updates: PackageProgress[] = [];
    const result = await createDebianSource(host()).run({ kind: "install", entry: entry("gimp") }, { onUpdate: (u) => updates.push(u) });
    expect(result).toEqual({ ok: true });
    expect(asked()).toHaveLength(2);
    expect(asked()[0]).toEndWith("--download-only install -- gimp");
    expect(asked()[1]).toEndWith("--force-confold install -- gimp");
    expect(updates.filter((u) => u.row).map((u) => [u.row, u.progress, u.cancelable])).toEqual([
      ["download", 25, true],
      ["configure", 75, false],
    ]);
    // The first start of Python can be slow on a busy machine.
  }, 10000);

  it("asks no question and waits for the lock", async () => {
    fakeApt(`[ "$DEBIAN_FRONTEND" = noninteractive ] && ! read -r _ && exit 0; exit 9`);
    expect(await createDebianSource(host()).run({ kind: "update-all" })).toEqual({ ok: true });
    for (const option of ["DPkg::Lock::Timeout=60", "--force-confdef", "--force-confold"]) expect(asked()[0]).toContain(option);
  });

  it("stops a download when canceled, and installs nothing", async () => {
    fakeApt(`status 'dlstatus:1:10:Retrieving file 1 of 9'; exec sleep 20`);
    const controller = new AbortController();
    const result = await createDebianSource(host()).run(
      { kind: "install", entry: entry("gimp") },
      { signal: controller.signal, onUpdate: (u) => u.row === "download" && controller.abort() },
    );
    expect(result).toEqual({ ok: false, canceled: true });
    expect(asked()).toHaveLength(1);
  }, 10000);

  it("finishes what dpkg has started, whatever is asked", async () => {
    fakeApt(`[ "$download" ] && exit 0; status 'pmstatus:gimp:10:Unpacking gimp'; sleep 0.5; status 'pmstatus:gimp:100:Installed gimp'; exit 0`);
    const controller = new AbortController();
    const seen: string[] = [];
    const result = await createDebianSource(host()).run(
      { kind: "install", entry: entry("gimp") },
      { signal: controller.signal, onUpdate: (u) => (seen.push(u.line), u.row === "configure" && controller.abort()) },
    );
    expect(seen).toContain("Installed gimp");
    expect(result).toEqual({ ok: true });
  }, 10000);

  it("says in words why apt failed", async () => {
    fakeApt(`echo 'E: Could not get lock /var/lib/dpkg/lock-frontend. It is held by process 812 (apt)' >&2; exit 100`);
    const result = await createDebianSource(host()).run({ kind: "remove", entry: entry("gimp") });
    expect(result.ok).toBe(false);
    expect(result.error).toStartWith("Another program is installing software.");
    expect(asked()).toHaveLength(1);
  });

  it("refuses by itself what is not a package or a .deb", async () => {
    fakeApt("exit 0");
    const bad = [["install", "-y"], ["install", "vim-"], ["remove", "a b"], ["install", "--no-remove"], ["install-file", "x.deb"], ["install-file", "/tmp/x.sh"], ["shell", "id"], ["upgrade", "x"], []];
    for (const args of bad) {
      const child = Bun.spawnSync(["python3", "-I", helper, ...args], { stdin: "ignore" });
      expect([args, child.exitCode]).toEqual([args, 2]);
    }
    expect(asked()).toEqual([]);
  }, 20000);

  it("is what the polkit action authorizes, with a password each time", () => {
    const policy = fs.readFileSync(path.join(ROOT, "rootfs/usr/share/polkit-1/actions/org.piloti.desktop.packages.policy"), "utf8");
    expect(policy).toContain(`policykit.exec.path">${HELPER}<`);
    expect([...policy.matchAll(/<allow_\w+>(.*?)</g)].map((m) => m[1])).toEqual(["auth_admin", "auth_admin", "auth_admin"]);
    expect(fs.statSync(path.join(ROOT, "rootfs", HELPER)).mode & 0o777).toBe(0o755);
  });
});

describe("the Debian source", () => {
  it("runs nothing for a name or a path that is not one", async () => {
    const spawned: string[][] = [];
    const source = createDebianSource(host(spawned));
    const bad: PackageAction[] = [
      { kind: "install", entry: entry("-oAPT::Update=1") },
      { kind: "remove", entry: entry("vim-") },
      { kind: "update", id: "a;reboot" },
      { kind: "install-file", path: "vim" },
      { kind: "install-file", path: "/tmp/not-a-deb.txt" },
      { kind: "install-file", path: "-o.deb" },
    ];
    for (const action of bad) {
      expect(isSafeAction(action)).toBe(false);
      expect((await source.run(action)).ok).toBe(false);
      expect((await source.plan(action)).error).toBeTruthy();
    }
    expect(spawned).toEqual([]);
  });

  it("a name is one argument, after --", async () => {
    const asked: string[][] = [];
    await createDebianSource(host([], (argv) => (asked.push(argv), { code: 0 }))).plan({ kind: "install", entry: entry("gimp") });
    expect(asked[0]).toEqual(["env", "LC_ALL=C.UTF-8", "apt-get", "-s", "install", "--", "gimp"]);
    expect(helperArgs({ kind: "remove", entry: entry("gimp"), deleteData: true })).toEqual(["purge", "gimp"]);
  });

  it("warns when the desktop goes, refuses when the system would", async () => {
    const plan = (stdout: string, action: PackageAction) => createDebianSource(host([], () => ({ code: 0, stdout }))).plan(action);
    const desktop = await plan("Remv piloti-desktop [0.29.0-1]\nRemv domicile [1.3.1-1]\n", { kind: "remove", entry: entry("domicile") });
    expect(desktop).toMatchObject({ confirm: true, desktop: ["piloti-desktop", "domicile"], essential: [] });
    const bash = await plan("Remv bash [5.3-4+b1]\n", { kind: "remove", entry: entry("bash", { protection: "essential" }) });
    expect(bash.essential).toEqual(["bash"]);
  });

  it("installs without removing anything when the plan removed nothing", async () => {
    const spawned: string[][] = [];
    fakeApt("exit 0");
    const source = createDebianSource(host(spawned, () => ({ code: 0, stdout: "Inst gimp (3.2.8-1 Debian:unstable [amd64])\n" })));
    const action: PackageAction = { kind: "install", entry: entry("gimp") };
    await source.plan(action);
    await source.run(action);
    expect(spawned[0]).toEqual(["pkexec", HELPER, "install", "--no-remove", "gimp"]);
  });

  it("a check that failed is not 'up to date'", async () => {
    const source = createDebianSource(host([], () => ({ code: 100, stderr: "E: Could not get lock /var/lib/apt/lists/lock" })));
    await expect(source.listUpdates()).rejects.toThrow("Another program");
  });

  it("a dismissed password prompt is a cancel, not an error", async () => {
    const dismissed = host();
    (dismissed.processes as { spawn: unknown }).spawn = async () => {
      const child = Bun.spawn(["sh", "-c", "exit 126"], { stdout: "pipe", stderr: "pipe" });
      return ok({ stdout: child.stdout, stderr: child.stderr, write: () => undefined, kill: () => undefined, exited: child.exited.then((code) => ok({ code })) });
    };
    expect(await createDebianSource(dismissed).run({ kind: "update-all" })).toEqual({ ok: false, canceled: true });
  });
});

describe("offline updates", () => {
  it("prepares and cancels them through the helper", () => {
    expect(helperArgs({ kind: "update-all", offline: true })).toEqual(["offline-prepare"]);
    expect(helperArgs({ kind: "update-all" })).toEqual(["upgrade"]);
    expect(helperArgs({ kind: "cancel-offline" })).toEqual(["offline-cancel"]);
  });
});
