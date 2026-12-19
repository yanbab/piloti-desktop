import { describe, expect, test } from "bun:test";
import { readNetworkState, setWiredActive } from "@/platform/native/network-manager";

type Host = Parameters<typeof readNetworkState>[0];

function host(devices: string) {
  const ran: string[][] = [];
  const run = async (argv: string[]) => {
    ran.push(argv);
    const stdout = argv.at(-1) === "device" ? devices : "";
    return { match: (on: { Ok: (r: unknown) => unknown }) => on.Ok({ code: 0, stdout, stderr: "" }) };
  };
  return { ran, host: { processes: { run } } as unknown as Host };
}

describe("wired connections", () => {
  test("tells a port turned off from one without a cable", async () => {
    const { host: h } = host(
      "enp1s0:ethernet:connected:Home\nenp2s0:ethernet:disconnected:\nenp3s0:ethernet:unavailable:\nwlan0:wifi:connected:W\n",
    );
    const state = await readNetworkState(h);
    expect(state?.wired.map((d) => [d.name, d.connected, d.available])).toEqual([
      ["enp1s0", true, true],
      ["enp2s0", false, true],
      ["enp3s0", false, false],
    ]);
  });

  test("connects and disconnects a port", async () => {
    const { host: h, ran } = host("");
    await setWiredActive(h, "enp1s0", false);
    await setWiredActive(h, "enp1s0", true);
    expect(ran).toEqual([
      ["nmcli", "device", "disconnect", "enp1s0"],
      ["nmcli", "device", "connect", "enp1s0"],
    ]);
  });
});
