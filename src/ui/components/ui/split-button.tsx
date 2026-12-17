/**
 * A button whose arrow opens a menu of other ways to do the same thing, as in
 * Nautilus: the main part does the usual one. `choices` are the menu's items,
 * each with an optional detail on its right.
 */
import * as React from "react";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "@/core/util/utils";
import { Button } from "@/ui/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/ui/components/ui/dropdown-menu";

export interface SplitButtonChoice {
  key: string;
  label: string;
  detail?: string;
  onSelect: () => void;
}

export function SplitButton({
  children,
  onClick,
  title,
  menuLabel,
  choices,
  size,
  className,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title?: string;
  /** The arrow's accessible name. */
  menuLabel: string;
  choices: readonly SplitButtonChoice[];
  size?: "sm";
  className?: string;
}) {
  return (
    <div data-slot="split-button" className={cn("flex items-stretch", className)}>
      <Button type="button" size={size} className="min-w-0 flex-1 rounded-r-none" title={title} onClick={onClick}>
        {children}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              size={size}
              keepIcon
              aria-label={menuLabel}
              className="w-5 rounded-l-none border-l border-white/30 px-0!"
            >
              <ChevronDownIcon className="size-3" />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="min-w-56">
          {choices.map((choice) => (
            <DropdownMenuItem key={choice.key} onClick={choice.onSelect}>
              <span className="flex min-w-0 flex-1 items-baseline justify-between gap-4">
                <span>{choice.label}</span>
                {choice.detail && <span className="truncate text-ui-caption opacity-60">{choice.detail}</span>}
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
