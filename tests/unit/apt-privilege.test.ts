import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { aptAdminCommand, aptAdminScript } from "@/core/apt/apt-privilege";

const sudoers = readFileSync("data/files/etc/sudoers.d/piloti-apt", "utf8")
  .split("\n")
  .find((l) => l.startsWith("%sudo"))!;

describe("passwordless apt", () => {
  it("only runs command lines the sudoers drop-in lists, word for word", () => {
    for (const action of ["update", "upgrade"] as const) {
      expect(sudoers).toContain(`NOPASSWD: ${aptAdminCommand(action).join(" ")}`.replace(/^.*NOPASSWD: /, ""));
      expect(aptAdminScript(action)).toContain(`exec sudo -n ${aptAdminCommand(action).join(" ")};`);
    }
  });
  it("lists no wildcard", () => {
    expect(sudoers).not.toContain("*");
  });
  it("falls back to pkexec only when sudo would ask", () => {
    expect(aptAdminScript("update")).toMatch(/^if sudo -n -l .* then exec sudo -n .* else exec pkexec /);
  });
});
