import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { aptAdminCommand, aptAdminScript } from "@/core/apt/apt-privilege";

const sudoers = readFileSync("rootfs/etc/sudoers.d/piloti-apt", "utf8")
  .split("\n")
  .find((l) => l.startsWith("%sudo"))!;

describe("passwordless apt", () => {
  it("only runs command lines the sudoers drop-in lists, word for word", () => {
    const command = aptAdminCommand("update").join(" ");
    expect(sudoers.split("NOPASSWD: ")[1]).toBe(command);
    expect(aptAdminScript("update")).toContain(`exec sudo -n ${command};`);
  });
  it("lists no wildcard", () => {
    expect(sudoers).not.toContain("*");
  });
  it("falls back to pkexec only when sudo would ask", () => {
    expect(aptAdminScript("update")).toMatch(/^if sudo -n -l .* then exec sudo -n .* else exec pkexec /);
  });
});
