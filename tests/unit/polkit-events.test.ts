import { describe, expect, it } from "bun:test";
import { applyPolkitEvent, parsePolkitEvent, type PolkitRequest } from "@/core/polkit/agent-events";

const begin = parsePolkitEvent(
  JSON.stringify({ type: "begin", id: "a1", action: "org.x.y", message: "Do it", icon: "", details: { program: "apt", n: 3 }, identities: ["root", "me"], identity: "me" }),
)!;

describe("polkit agent events", () => {
  it("ignores lines that are not events", () => {
    expect(parsePolkitEvent("not json")).toBeNull();
    expect(parsePolkitEvent('{"type":"nope"}')).toBeNull();
    expect(parsePolkitEvent('{"type":"begin","id":"a","identities":[]}')).toBeNull();
  });
  it("follows a request from begin to end", () => {
    let list: PolkitRequest[] = [];
    list = applyPolkitEvent(list, begin);
    expect(list[0]?.details).toEqual({ program: "apt" });
    list = applyPolkitEvent(list, { type: "prompt", id: "a1", text: "Password:", echo: false });
    expect(list[0]?.prompt).toEqual({ text: "Password:", echo: false });
    list = applyPolkitEvent(list, { type: "retry", id: "a1" });
    expect(list[0]).toMatchObject({ prompt: null, retry: true });
    list = applyPolkitEvent(list, { type: "end", id: "a1", ok: true });
    expect(list).toEqual([]);
  });
});
