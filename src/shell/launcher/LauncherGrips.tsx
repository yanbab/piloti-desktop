/** The Launcher's edges and corners, pulled to resize it. */
import * as React from "react";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import type { useLauncherFrame } from "./use-launcher-frame";

export function LauncherGrips({
  handleSidePointerDown,
  handleResizePointerDown,
  resetFrame,
}: Pick<ReturnType<typeof useLauncherFrame>, "handleSidePointerDown" | "handleResizePointerDown" | "resetFrame">) {
  return (
    <>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={_("Resize launcher height")}
        onPointerDown={handleResizePointerDown}
        onDoubleClick={resetFrame}
        className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize select-none"
      />
      {([-1, 1] as const).map((side) => (
        <React.Fragment key={side}>
          <div
            aria-hidden
            onPointerDown={handleSidePointerDown(side, false)}
            className={cn("absolute inset-y-0 w-1.5 cursor-ew-resize select-none", side < 0 ? "left-0" : "right-0")}
          />
          <div
            aria-hidden
            onPointerDown={handleSidePointerDown(side, true)}
            className={cn(
              "absolute bottom-0 size-3 select-none",
              side < 0 ? "left-0 cursor-nesw-resize" : "right-0 cursor-nwse-resize",
            )}
          />
        </React.Fragment>
      ))}
    </>
  );
}
