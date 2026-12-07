import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { createWebOs } from "@/platform/web/webos";

const SRC = path.resolve(import.meta.dir, "../../src");
const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : /\.tsx?$/.test(e.name) ? [full] : [];
  });

describe("piloti-webos", () => {
  it("only platform/web imports platform/web/webos", () => {
    const offenders = walk(SRC)
      .filter((f) => !f.startsWith(path.join(SRC, "platform/web")))
      .filter((f) => /@\/platform\/web\/webos/.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it("identifies itself as piloti-webos", async () => {
    expect((await createWebOs().identity()).sysname).toBe("piloti-webos");
  });

  it("runs registered commands and reports unknown ones", async () => {
    const os = createWebOs([
      { name: "true", flags: [], run: async () => ({ code: 0, stdout: "", stderr: "" }) },
    ]);
    expect(await os.listCommands()).toEqual(["true", "uname", "which"]);
    expect((await os.run(["true"])).code).toBe(0);
    expect((await os.run(["nope"])).code).toBe(127);
  });
});

describe("piloti-webos sample", () => {
  it("reads the fake /proc as a system sample", async () => {
    const sample = await createWebOs().sample();
    expect(sample).not.toBeNull();
    expect(sample!.processes.size).toBeGreaterThan(0);
  });
});
