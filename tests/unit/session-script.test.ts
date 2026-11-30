import { describe, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LOG_OUT } from "@/platform/shared/system-commands";

const SCRIPT = path.resolve(import.meta.dir, "../../data/files/usr/share/piloti-desktop/run-session.sh");

const run = (command: string, input = "") =>
  spawnSync("sh", [SCRIPT, "sh", "-c", command], { input, encoding: "utf8" });

/** A desktop that, like Domicile, exits 1 when asked to stop. */
const DESKTOP = 'trap "echo stopped; exit 1" TERM; echo up; while :; do sleep 0.05; done';

/** Starts the desktop under the script, calls `stop` once it is up. */
function stopped(stop: (pid: number) => void): Promise<{ code: number | null; output: string }> {
  const child = spawn("sh", [SCRIPT, "sh", "-c", DESKTOP]);
  let output = "";
  child.stdout.on("data", (data) => {
    if (!output) stop(child.pid!);
    output += data;
  });
  return new Promise((resolve) => child.on("close", (code) => resolve({ code, output })));
}

describe("run-session.sh", () => {
  test("turns the status SDDM reads as a failed login into 0", () => {
    expect(run("exit 1").status).toBe(0);
  });

  test("keeps the other statuses", () => {
    expect(run("exit 0").status).toBe(0);
    expect(run("exit 69").status).toBe(69);
  });

  // Linux only: reads the child's signal mask from /proc.
  test.skipIf(!fs.existsSync("/proc/self/status"))("leaves SIGINT and SIGQUIT to the desktop's programs", () => {
    const ignored = BigInt(`0x${run("grep SigIgn /proc/self/status").stdout.split(/\s+/)[1]}`);
    expect(ignored & 0b110n).toBe(0n);
  });

  test("keeps the standard input", () => {
    expect(run("cat", "typed").stdout).toBe("typed");
  });

  for (const signal of ["SIGTERM", "SIGHUP"] as const) {
    test(`stops the desktop on ${signal}`, async () => {
      const result = await stopped((pid) => process.kill(pid, signal));
      expect(result).toEqual({ code: 0, output: "up\nstopped\n" });
    });
  }

  test("Log Out stops the desktop through the script", async () => {
    // `$PILOTI_SESSION_PID` is what the desktop's own processes inherit.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-session-"));
    const pidFile = path.join(dir, "pid");
    const result = await new Promise<number | null>((resolve) => {
      const child = spawn("sh", [SCRIPT, "sh", "-c", `echo "$PILOTI_SESSION_PID" > "${pidFile}"; ${DESKTOP}`]);
      child.stdout.once("data", () => {
        const pid = fs.readFileSync(pidFile, "utf8").trim();
        spawnSync("sh", ["-c", LOG_OUT], { env: { ...process.env, PILOTI_SESSION_PID: pid } });
      });
      child.on("close", resolve);
    });
    fs.rmSync(dir, { recursive: true });
    expect(result).toBe(0);
  });
});
