import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { cn } from "@/core/util/utils";
import { PopupSurfaceScope, usePopupSurfaceState } from "@/ui/hooks/popup-layer";
import { MENU_POPUP_CLASS } from "./menu-styles";

function Popover({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: PopoverPrimitive.Root.Props) {
  const state = usePopupSurfaceState({ open, defaultOpen, onOpenChange, hearsEarlyFocusOut: true });
  return <PopoverPrimitive.Root data-slot="popover" {...props} {...state} />;
}

const PopoverTrigger = PopoverPrimitive.Trigger;

function PopoverContent({
  className,
  side = "bottom",
  sideOffset = 8,
  align = "end",
  alignOffset,
  arrow = true,
  children,
  ...props
}: PopoverPrimitive.Popup.Props & {
  side?: "top" | "bottom" | "left" | "right";
  sideOffset?: number;
  align?: "start" | "center" | "end";
  alignOffset?: number;
  /** The tip pointing at the trigger; popups of the menu bar have none. */
  arrow?: boolean;
}) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        className="z-[860]"
      >
        <PopupSurfaceScope>
          <PopoverPrimitive.Popup
            data-slot="popover-content"
            className={cn(
              MENU_POPUP_CLASS,
              "w-72 p-3 text-ui-body text-ui-label outline-none",
              className,
            )}
            {...props}
          >
            {arrow && (
              <PopoverPrimitive.Arrow className="data-[side=top]:-bottom-2 data-[side=bottom]:-top-2 data-[side=left]:-right-2 data-[side=right]:-left-2 data-[side=bottom]:rotate-0 data-[side=top]:rotate-180 data-[side=left]:-rotate-90 data-[side=right]:rotate-90">
                <svg width="16" height="8" viewBox="0 0 16 8" fill="none" aria-hidden="true">
                  <path
                    d="M0 8L8 0L16 8Z"
                    className="fill-ui-popover stroke-ui-separator"
                  />
                </svg>
              </PopoverPrimitive.Arrow>
            )}
            {children}
          </PopoverPrimitive.Popup>
        </PopupSurfaceScope>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}

export { Popover, PopoverContent, PopoverTrigger };

