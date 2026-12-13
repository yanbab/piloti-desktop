import { describe, expect, test } from "bun:test";
import { openAppModule } from "@/platform/native/app-modules";

const ok = <T>(value: T) => ({ match: <R>(on: { Ok: (v: T) => R }) => on.Ok(value) });

/** A desktop whose windows take their file `startMs` after being started. */
function desktop(startMs: number) {
  let request = "";
  const taken: string[] = [];
  const piloti = {
    files: {
      stat: async () => ok({}),
      createDir: async () => ok(undefined),
      write: async (_path: string, text: string) => ok(void (request = text)),
      readText: async () => ok(request),
    },
    processes: {
      launch: () =>
        setTimeout(() => {
          taken.push(request);
          request = "";
        }, startMs),
    },
  };
  return { piloti: piloti as never, taken };
}

describe("opening app windows", () => {
  test("folders opened at once each reach their own window", async () => {
    const { piloti, taken } = desktop(60);
    const paths = ["/usr/lib", "/usr/bin", "/etc"];
    await Promise.all(paths.map((path) => openAppModule(piloti, "files", path)));
    await new Promise((r) => setTimeout(r, 120));
    expect(taken).toEqual(paths);
  });

  test("a window without a file does not take the one before's", async () => {
    const { piloti, taken } = desktop(60);
    await Promise.all([openAppModule(piloti, "texts", "/a.txt"), openAppModule(piloti, "texts")]);
    await new Promise((r) => setTimeout(r, 120));
    expect(taken).toEqual(["/a.txt", ""]);
  });
});
