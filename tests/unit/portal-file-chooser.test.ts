import { describe, expect, test } from "bun:test";
import { chooseFilesWithPortal, urisToPaths } from "@/platform/shared/portal-file-chooser";

const ok = <T,>(v: T) => ({ match: (h: { Ok: (v: T) => unknown }) => h.Ok(v) });

describe("portal file chooser", () => {
  test("turns file URIs, plain or as a variant, into paths", () => {
    expect(urisToPaths({ signature: "as", value: ["file:///home/u/a%20b.txt", "http://x"] })).toEqual(["/home/u/a b.txt"]);
    expect(urisToPaths(["file:///tmp/x"])).toEqual(["/tmp/x"]);
    expect(urisToPaths(undefined)).toEqual([]);
  });

  test("returns the paths of the response whose handle the call returned", async () => {
    const handle = "/org/freedesktop/portal/desktop/request/1_2/piloti";
    const signals = [
      { path: "/other", body: [0, {}] },
      { path: handle, body: [0, { uris: { signature: "as", value: ["file:///tmp/a.md"] } }] },
    ];
    const dbus = {
      match: async () =>
        ok({
          items: new ReadableStream({
            start(c) {
              for (const s of signals) c.enqueue({ kind: 0, item: s });
            },
          }),
          stop() {},
        }),
      call: async () => ok({ signature: "o", body: [handle] }),
    };
    expect(await chooseFilesWithPortal(dbus as never, { title: "Open" })).toEqual(["/tmp/a.md"]);
  });

  test("a cancelled dialog gives null", async () => {
    const handle = "/r";
    const dbus = {
      match: async () =>
        ok({ items: new ReadableStream({ start(c) { c.enqueue({ kind: 0, item: { path: handle, body: [1, {}] } }); } }), stop() {} }),
      call: async () => ok({ signature: "o", body: [handle] }),
    };
    expect(await chooseFilesWithPortal(dbus as never, { title: "Open" })).toBeNull();
  });
});
