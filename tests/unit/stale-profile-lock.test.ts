import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(import.meta.dir, "../../data/files/usr/share/piloti-desktop/clear-stale-lock.sh");
const LINKS = ["SingletonCookie", "SingletonLock", "SingletonSocket"];

/** Runs the script on a state directory whose profiles are locked by `owners`. */
function run(owners: Record<string, string>) {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-lock-"));
  for (const [profile, owner] of Object.entries(owners)) {
    fs.mkdirSync(path.join(state, profile));
    for (const name of LINKS) fs.symlinkSync(name === "SingletonLock" ? owner : "x", path.join(state, profile, name));
  }
  const { status } = spawnSync("sh", [SCRIPT, state]);
  const left = Object.fromEntries(
    Object.keys(owners).map((profile) => [profile, fs.readdirSync(path.join(state, profile)).sort()]),
  );
  fs.rmSync(state, { recursive: true });
  return { status, left };
}

describe("clear-stale-lock.sh", () => {
  // `uname -n` is what the script compares with.
  const host = spawnSync("uname", ["-n"]).stdout.toString().trim();

  test("removes the locks another host name left, in every profile", () => {
    const { status, left } = run({ profile: "old-name-1073", "profile-2": "old-name-99" });
    expect(status).toBe(0);
    expect(left).toEqual({ profile: [], "profile-2": [] });
  });

  test("leaves a lock of this host to the engine", () => {
    expect(run({ profile: `${host}-1073` }).left).toEqual({ profile: LINKS });
  });

  test("does nothing without a profile", () => {
    expect(run({}).status).toBe(0);
  });
});
