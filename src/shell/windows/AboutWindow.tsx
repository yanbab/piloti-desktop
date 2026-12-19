import * as React from "react";
import { createPortal } from "react-dom";
import { isCloseOnLeft, Window, WindowControls, WindowMain } from "@/ui/components/ui/window";
import { useDesktopSetting } from "@/ui/context/DesktopStateContext";
import { currentTopZ, nextZ } from "@/ui/context/windows/z-order";
import { cn } from "@/core/util/utils";

/**
 * A small "About" window, as tall as its content. It sits among the other
 * windows: on the workspace it was asked for on, in the work area, behind the
 * window clicked next.
 */
export function AboutWindow({
  width,
  asked,
  index = 0,
  onClose,
  className,
  children,
}: {
  width: number;
  /** Changes when it is asked for again: it comes to the front, here. */
  asked: number;
  /** Staggers several. */
  index?: number;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const closeOnLeft = isCloseOnLeft(useDesktopSetting("windowButtonLayout"));
  const activeWorkspace = useDesktopSetting("activeWorkspace");
  const [stage] = React.useState(() => document.querySelector<HTMLElement>("[data-window-stage]"));
  const [place, setPlace] = React.useState(() => ({ asked, workspace: activeWorkspace, zIndex: nextZ() }));
  React.useEffect(() => {
    setPlace((p) => (p.asked === asked ? p : { asked, workspace: activeWorkspace, zIndex: nextZ() }));
  }, [asked, activeWorkspace]);
  const raise = () => setPlace((p) => (p.zIndex === currentTopZ() ? p : { ...p, zIndex: nextZ() }));

  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = React.useState(0);
  const [pos, setPos] = React.useState({ x: 0, y: 0 });
  React.useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => Math.ceil(el.getBoundingClientRect().height);
    const first = measure();
    setHeight(first);
    setPos({
      x: Math.max(24, Math.round(((stage?.clientWidth ?? window.innerWidth) - width) / 2)) + index * 24,
      y: Math.max(24, Math.round(((stage?.clientHeight ?? window.innerHeight) - first) / 2)) + index * 24,
    });
    const observer = new ResizeObserver(() => setHeight(measure()));
    observer.observe(el);
    return () => observer.disconnect();
    // Placed once: then it is where it was dragged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const frame = (
    <Window
      position={pos}
      onPositionChange={setPos}
      size={{ width, height }}
      draggable
      resizable={false}
      bounds="parent"
      buttonLayout={closeOnLeft ? "close:" : ":close"}
      onClose={onClose}
      onPointerDownCapture={raise}
      style={{
        position: stage ? "absolute" : "fixed",
        top: 0,
        left: 0,
        zIndex: place.zIndex,
        // Not `display`: hidden, its content would measure 0.
        visibility: activeWorkspace === place.workspace ? undefined : "hidden",
      }}
    >
      <WindowMain className={cn("relative", className)}>
        <div className={cn("absolute top-2.5 z-10", closeOnLeft ? "left-2.5" : "right-2.5")} data-window-no-drag>
          <WindowControls side={closeOnLeft ? "left" : "right"} />
        </div>
        <div ref={contentRef} className="flex flex-col rounded-[inherit]">
          {children}
        </div>
      </WindowMain>
    </Window>
  );
  return stage ? createPortal(frame, stage) : frame;
}
