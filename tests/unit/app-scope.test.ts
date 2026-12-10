import { expect, test } from "bun:test";
import { inAppScope } from "@/core/apps/app-scope";

// Without a user manager, as in CI or on a Mac.
const run = (argv: string[]) =>
  Bun.spawnSync(inAppScope(argv), { env: { PATH: process.env.PATH ?? "", XDG_RUNTIME_DIR: "/nonexistent" } });

test("runs the program as it is without a systemd user manager", () => {
  const done = run(["printf", "%s|", "a b", "$HOME", "--flag"]);
  expect(done.stdout.toString()).toBe("a b|$HOME|--flag|");
  expect(done.exitCode).toBe(0);
});

test("a program that is not there still ends with an error", () => {
  expect(run(["piloti-no-such-program"]).exitCode).toBe(127);
});
