import { describe, expect, it } from "bun:test";
import {
  PILOTI_SCALE_PROFILE_NAME,
  readDisplayScalesFromDomicileConfig,
  writeDisplayScaleToDomicileConfig,
} from "@/core/config/display-scale";

describe("display scale config (domicile.json)", () => {
  it("reads scales from piloti-scale profile and falls back to hidpi", () => {
    const withPiloti = JSON.stringify({
      output: {
        profiles: [
          { name: "hidpi", displays: [{ display: "DP-1", scale: 1.5 }] },
          { name: PILOTI_SCALE_PROFILE_NAME, displays: [{ display: "DP-1", scale: 2 }] },
        ],
      },
    });
    expect(readDisplayScalesFromDomicileConfig(withPiloti)).toEqual({ "DP-1": 2 });

    const withHidpiOnly = JSON.stringify({
      output: {
        profiles: [{ name: "hidpi", displays: [{ display: "eDP-1", scale: 2 }] }],
      },
    });
    expect(readDisplayScalesFromDomicileConfig(withHidpiOnly)).toEqual({ "eDP-1": 2 });
  });

  it("writes scale into piloti-scale while preserving other keys and profiles", () => {
    const initial = JSON.stringify({
      theme: { accent_color: "#2ec27e" },
      output: {
        profiles: [{ name: "desk", displays: [{ display: "HDMI-1", scale: 1 }] }],
      },
    });

    const updated = writeDisplayScaleToDomicileConfig(initial, "eDP-1", 2);
    const parsed = JSON.parse(updated);
    expect(parsed.theme).toEqual({ accent_color: "#2ec27e" });
    expect(parsed.output.profiles).toHaveLength(2);
    expect(parsed.output.profiles[0]).toEqual({
      name: "desk",
      displays: [{ display: "HDMI-1", scale: 1 }],
    });
    expect(parsed.output.profiles[1]).toEqual({
      name: PILOTI_SCALE_PROFILE_NAME,
      displays: [{ display: "eDP-1", scale: 2 }],
    });

    const updatedAgain = writeDisplayScaleToDomicileConfig(updated, "eDP-1", 1.5);
    expect(readDisplayScalesFromDomicileConfig(updatedAgain)).toEqual({ "eDP-1": 1.5 });
  });

  it("leaves invalid JSON untouched", () => {
    expect(writeDisplayScaleToDomicileConfig("{broken", "DP-1", 2)).toBe("{broken");
    expect(readDisplayScalesFromDomicileConfig("{broken")).toEqual({});
  });
});

