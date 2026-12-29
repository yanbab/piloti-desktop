import { describe, expect, test } from "bun:test";
import {
  checkHostname, checkPassword, checkUsername, firstBootErrors, firstBootRequest,
  needsFirstBoot, suggestHostname, suggestUsername, type FirstBootForm,
} from "@/core/install/first-boot";
import { readAutologin, readGdmAutologin } from "@/core/install/autologin";
import { formatDiskSize, parseDisks, parseInstallEvent, planPartitions } from "@/core/install/disks";

const form: FirstBootForm = {
  language: "fr", keyboardLayout: "fr", keyboardVariant: "", timezone: "Europe/Paris",
  fullName: "Éloïse Dupont", username: "eloise", password: "s3cret", passwordAgain: "s3cret",
  hostname: "eloise-pc", admin: true, autologin: true,
};

describe("first boot fields", () => {
  test("login names", () => {
    expect(checkUsername("eloise")).toBeNull();
    expect(checkUsername("")).toBe("empty");
    expect(checkUsername("Eloise")).toBe("invalid");
    expect(checkUsername("1abc")).toBe("invalid");
    expect(checkUsername("root")).toBe("reserved");
    expect(checkUsername("user")).toBe("reserved");
    expect(checkUsername("a".repeat(32))).toBe("invalid");
  });
  test("host names", () => {
    expect(checkHostname("piloti")).toBeNull();
    expect(checkHostname("-x")).toBe("invalid");
    expect(checkHostname("a_b")).toBe("invalid");
  });
  test("passwords", () => {
    expect(checkPassword("", "")).toBe("empty");
    expect(checkPassword("a", "b")).toBe("mismatch");
    expect(checkPassword("a\nb", "a\nb")).toBe("invalid");
    expect(checkPassword("a", "a")).toBeNull();
  });
  test("suggestions", () => {
    expect(suggestUsername("Éloïse Dupont")).toBe("eloise");
    expect(suggestUsername("  42 Bob")).toBe("");
    expect(suggestHostname("eloise")).toBe("eloise-pc");
    expect(suggestHostname("")).toBe("piloti");
  });
  test("the form and its request", () => {
    expect(firstBootErrors(form)).toEqual({});
    expect(firstBootErrors({ ...form, fullName: "a:b", timezone: "" })).toEqual({ fullName: "invalid", timezone: "empty" });
    const request = firstBootRequest(form);
    expect(request.locale).toBe("fr_FR.UTF-8");
    expect(request.full_name).toBe("Éloïse Dupont");
    expect(request.autologin).toBe(true);
    expect(request).not.toHaveProperty("passwordAgain");
  });
  test("the assistant shows only without an account", () => {
    expect(needsFirstBoot(true, 0)).toBe(true);
    expect(needsFirstBoot(true, 1)).toBe(false);
    expect(needsFirstBoot(false, 0)).toBe(false);
  });
});

describe("install disks", () => {
  const lsblk = JSON.stringify({
    blockdevices: [
      { name: "sr0", path: "/dev/sr0", type: "rom", size: 1500000000 },
      { name: "sda", path: "/dev/sda", type: "disk", size: 4e9, model: "Stick ", rm: "1", mountpoints: [null],
        children: [{ name: "sda1", type: "part", mountpoints: ["/run/live/medium"] }] },
      { name: "vdb", path: "/dev/vdb", type: "disk", size: 5e9, model: "tiny", rm: false },
      { name: "zram0", path: "/dev/zram0", type: "disk", size: 16e9, mountpoints: ["[SWAP]"] },
      { name: "loop0", path: "/dev/loop0", type: "loop", size: 1e9 },
      { name: "nvme0n1", path: "/dev/nvme0n1", type: "disk", size: 512110190592, model: "Samsung", rm: false, ro: false, mountpoints: [null] },
    ],
  });
  test("whole disks only, usable first", () => {
    const disks = parseDisks(lsblk);
    expect(disks.map((d) => d.name)).toEqual(["nvme0n1", "sda", "vdb"]);
    expect(disks[0]!.blocked).toBeNull();
    expect(disks[1]!.blocked).toBe("live-medium");
    expect(disks[1]!.removable).toBe(true);
    expect(disks[2]!.blocked).toBe("too-small");
    expect(parseDisks("nope")).toEqual([]);
  });
  test("layout", () => {
    expect(planPartitions(2 * 1024 ** 3)).toBeNull();
    const plan = planPartitions(100 * 1024 ** 3)!;
    expect(plan.esp.start).toBe(plan.bios.start + plan.bios.size);
    expect(plan.root.start).toBe(plan.esp.start + plan.esp.size);
    expect(plan.root.start + plan.root.size).toBe(100 * 1024 - 1);
  });
  test("sizes and events", () => {
    expect(formatDiskSize(512110190592)).toBe("512 GB");
    expect(formatDiskSize(2e12)).toBe("2.0 TB");
    expect(parseInstallEvent('{"step":"copy","percent":42}')).toEqual({ step: "copy", percent: 42 });
    expect(parseInstallEvent("garbage")).toBeNull();
  });
});

import { checkWifiPassword, parseWifiScan, splitTerse } from "@/core/install/wifi";

describe("first boot Wi-Fi", () => {
  test("terse lines with escaped colons", () => {
    expect(splitTerse("*:My\\:Net:80:WPA2")).toEqual(["*", "My:Net", "80", "WPA2"]);
  });
  test("one row per network, strongest first, connected on top", () => {
    const list = parseWifiScan(" :Cafe:40:\n :Home:60:WPA2\n :Home:90:WPA2\n*:Work:30:WPA2 WPA3\n :--hidden:10:WPA2\n::50:WPA2\n");
    expect(list.map((n) => [n.ssid, n.signal, n.secured, n.connected])).toEqual([
      ["Work", 30, true, true],
      ["Home", 90, true, false],
      ["Cafe", 40, false, false],
      ["--hidden", 10, true, false],
    ]);
  });
  test("WPA password length", () => {
    expect(checkWifiPassword("short")).toBe(false);
    expect(checkWifiPassword("longenough")).toBe(true);
    expect(checkWifiPassword("g".repeat(64))).toBe(false);
    expect(checkWifiPassword("f".repeat(64))).toBe(true);
  });
});

describe("automatic login", () => {
  const toml = '[terminal]\nvt = 1\n\n[default_session]\ncommand = "/usr/bin/piloti-greeter"\nuser = "_greetd"\n';
  test("reads the initial session only", () => {
    expect(readAutologin(toml)).toBeNull();
    expect(readAutologin(`${toml}\n[initial_session]\ncommand = "/usr/bin/piloti-session"\nuser = "eloise"\n`)).toBe("eloise");
  });
  test("set-autologin replaces or removes the initial session and keeps the rest", () => {
    const fs = require("node:fs");
    const os = require("node:os");
    const path = require("node:path");
    const { spawnSync } = require("node:child_process");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-al-"));
    const file = path.join(dir, "config.toml");
    fs.writeFileSync(file, toml);
    const script = path.resolve(import.meta.dir, "../../rootfs/usr/libexec/piloti-desktop/set-autologin");
    const run = (arg: string) =>
      spawnSync("python3", ["-I", script, arg], { env: { ...process.env, PILOTI_GREETD_CONFIG: file } }).status;
    expect(run("eloise")).toBe(0);
    expect(readAutologin(fs.readFileSync(file, "utf8"))).toBe("eloise");
    expect(run("bob")).toBe(0);
    const bob = fs.readFileSync(file, "utf8");
    expect(readAutologin(bob)).toBe("bob");
    expect(bob.match(/\[initial_session\]/g)).toHaveLength(1);
    expect(bob.startsWith(toml.trimEnd())).toBe(true);
    expect(run("-")).toBe(0);
    expect(fs.readFileSync(file, "utf8")).toBe(toml);
    expect(run('x"; rm')).toBe(2);
    fs.rmSync(dir, { recursive: true });
  });
  test("GDM: the keys are replaced in [daemon], comments and other sections stay", () => {
    const fs = require("node:fs");
    const os = require("node:os");
    const path = require("node:path");
    const { spawnSync } = require("node:child_process");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-gdm-"));
    const file = path.join(dir, "daemon.conf");
    const original = "[daemon]\n#AutomaticLoginEnable = true\n#AutomaticLogin = user1\nWaylandEnable=true\n\n[security]\n";
    fs.writeFileSync(file, original);
    const script = path.resolve(import.meta.dir, "../../rootfs/usr/libexec/piloti-desktop/set-autologin");
    const run = (arg: string) =>
      spawnSync("python3", ["-I", script, arg], { env: { ...process.env, PILOTI_GDM_CONFIG: file, PILOTI_GREETD_CONFIG: path.join(dir, "none") } }).status;
    expect(readGdmAutologin(original)).toBeNull();
    expect(run("eloise")).toBe(0);
    const on = fs.readFileSync(file, "utf8");
    expect(readGdmAutologin(on)).toBe("eloise");
    expect(on).toContain("WaylandEnable=true");
    expect(on).toContain("[security]");
    expect(run("bob")).toBe(0);
    expect(readGdmAutologin(fs.readFileSync(file, "utf8"))).toBe("bob");
    expect(fs.readFileSync(file, "utf8").match(/AutomaticLogin=/g)).toHaveLength(1);
    expect(run("-")).toBe(0);
    const off = fs.readFileSync(file, "utf8");
    expect(readGdmAutologin(off)).toBeNull();
    expect(off).toContain("#AutomaticLoginEnable = true");
    fs.rmSync(dir, { recursive: true });
  });
});
