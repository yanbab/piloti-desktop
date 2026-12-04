import * as React from "react";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { Input } from "@/ui/components/ui/input";
import { ChevronDownIcon, ChevronUpIcon, SearchIcon, XIcon } from "@/ui/components/ui/symbols";

export interface ReplaceBarProps {
  open: boolean;
  findQuery: string;
  onFindQueryChange: (query: string) => void;
  replaceValue: string;
  onReplaceValueChange: (value: string) => void;
  matchCount: number;
  findInputRef?: React.RefObject<HTMLInputElement | null>;
  replaceInputRef?: React.RefObject<HTMLInputElement | null>;
  onStepFind: (backwards: boolean) => void;
  onReplace: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
}

/** Compact Find & Replace bar displayed below the header bar (`Ctrl+H`). */
export function ReplaceBar({
  open,
  findQuery,
  onFindQueryChange,
  replaceValue,
  onReplaceValueChange,
  matchCount,
  findInputRef,
  replaceInputRef,
  onStepFind,
  onReplace,
  onReplaceAll,
  onClose,
}: ReplaceBarProps) {
  if (!open) return null;

  const hasQuery = findQuery.trim().length > 0;
  const hasMatches = matchCount > 0;

  return (
    <div
      role="region"
      aria-label={_("Find & Replace")}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ui-separator bg-ui-group px-3 py-1.5"
    >
      <div className="relative flex min-w-44 flex-1 items-center gap-1">
        <SearchIcon className="pointer-events-none absolute left-2 size-3.5 text-ui-label-secondary" />
        <Input
          ref={findInputRef}
          type="search"
          aria-label={_("Find")}
          placeholder={_("Find")}
          value={findQuery}
          onChange={(e) => onFindQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              onStepFind(e.shiftKey);
            }
          }}
          className="h-ui-toolbar pl-7 [&::-webkit-search-cancel-button]:hidden"
        />
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label={_("Previous match")}
          title={_("Previous match")}
          disabled={!hasMatches}
          onClick={() => onStepFind(true)}
        >
          <ChevronUpIcon className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label={_("Next match")}
          title={_("Next match")}
          disabled={!hasMatches}
          onClick={() => onStepFind(false)}
        >
          <ChevronDownIcon className="size-3.5" />
        </Button>
        {hasQuery && (
          <span className="shrink-0 font-mono text-ui-caption text-ui-label-secondary tabular-nums">
            {_("%d found", matchCount)}
          </span>
        )}
      </div>

      <div className="flex min-w-44 flex-1 items-center gap-1.5">
        <Input
          ref={replaceInputRef}
          type="text"
          aria-label={_("Replace with")}
          placeholder={_("Replace with")}
          value={replaceValue}
          onChange={(e) => onReplaceValueChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              if (hasMatches) onReplace();
            }
          }}
          className="h-ui-toolbar"
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!hasMatches}
          onClick={onReplace}
        >
          {_("Replace")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!hasMatches}
          onClick={onReplaceAll}
        >
          {_("Replace All")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={_("Close")}
          title={_("Close")}
          onClick={onClose}
        >
          <XIcon className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}

