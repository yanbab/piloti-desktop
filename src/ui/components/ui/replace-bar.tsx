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

/**
 * Compact Find & Replace bar displayed below the header bar (`Ctrl+H`).
 * Styled via `styles/components/replace-bar.css`.
 */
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
      className="ui-replace-bar"
    >
      <div className="ui-replace-bar-group">
        <SearchIcon className="ui-replace-bar-search-icon" />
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
          data-with-icon=""
          className="ui-replace-bar-input"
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
          <ChevronUpIcon />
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
          <ChevronDownIcon />
        </Button>
        {hasQuery && (
          <span className="ui-replace-bar-count">
            {_("%d found", matchCount)}
          </span>
        )}
      </div>

      <div className="ui-replace-bar-group">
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
          className="ui-replace-bar-input"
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
          <XIcon />
        </Button>
      </div>
    </div>
  );
}
