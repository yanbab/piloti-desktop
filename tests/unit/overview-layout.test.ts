import { describe, expect, test } from "bun:test";
import { computeOverviewWindowLayouts, overviewFrameOf } from "@/shell/overview/overview-layout";
import type { DesktopWindowInstance } from "@/ui/context/WindowsContext";

const workArea = { x: 0, y: 0, width: 1440, height: 790 };
const stage = { width: 1440, height: 870 };
const win = (extra: Partial<DesktopWindowInstance>) =>
  ({ id: "a", position: { x: 500, y: 200 }, size: { width: 400, height: 300 }, ...extra }) as DesktopWindowInstance;

describe("overview layout", () => {
  test("a maximized window starts from the work area, not from its saved bounds", () => {
    const frameOf = overviewFrameOf(workArea, stage);
    const layout = computeOverviewWindowLayouts([win({ maximized: true })], 1440, 870, frameOf).get("a")!;
    expect(layout.dx).toBeCloseTo(layout.targetX - workArea.x);
    expect(layout.dy).toBeCloseTo(layout.targetY - workArea.y);
    expect(layout.scaledWidth / layout.scaledHeight).toBeCloseTo(1440 / 790);
  });

  test("a fullscreen window fills the stage; others keep their bounds", () => {
    const frameOf = overviewFrameOf(workArea, stage);
    expect(frameOf(win({ fullscreen: true }))).toEqual({ x: 0, y: 0, ...stage });
    expect(frameOf(win({}))).toEqual({ x: 500, y: 200, width: 400, height: 300 });
  });
});
