import * as React from "react";
import { cn } from "@/core/util/utils";
import { InlineCompletionInput } from "@/ui/components/ui/inline-completion-input";
import { AddressSuggestionList } from "@/ui/components/address-bar/AddressSuggestionList";
import type { AddressField } from "@/ui/components/address-bar/use-address-field";

/**
 * An address bar in a header: at rest, the app's own title (`children`: the
 * page title and padlock, the folder name), which opens the field on a
 * click; while editing, the field and its suggestions. State comes from
 * `useAddressField`.
 */
export function AddressBar({
  field,
  label,
  placeholder,
  suggestionsLabel,
  suggestionsHeading,
  className,
  boxClassName,
  inputClassName,
  ghostClassName,
  children,
  boxed,
  leading,
  trailing,
}: {
  field: AddressField;
  /** The field's accessible name ("Address", "Folder path"). */
  label: string;
  placeholder?: string;
  suggestionsLabel: string;
  suggestionsHeading?: string;
  /** The form while editing. */
  className?: string;
  /** The box around the text (width, colours). */
  boxClassName?: string;
  /** The text (font). */
  inputClassName?: string;
  /** The completion after the caret (colour on a tinted header). */
  ghostClassName?: string;
  children: React.ReactNode;
  /**
   * A box at rest too, filling the room (Web Browser, Folders): `children` is
   * the text a click edits, `leading` and `trailing` stay in the box.
   */
  boxed?: boolean;
  /** Before the text: the site's security, the folder's icon. */
  leading?: React.ReactNode;
  /** After the text: the bookmark star. */
  trailing?: React.ReactNode;
}) {
  if (boxed) {
    const props = { field, label, placeholder, suggestionsLabel, suggestionsHeading, className, boxClassName, inputClassName, ghostClassName, leading, trailing };
    return <BoxedAddressBar {...props}>{children}</BoxedAddressBar>;
  }
  if (!field.editing) return <>{children}</>;
  return (
    <form
      onSubmit={field.onSubmit}
      data-window-no-drag
      data-slot="address-bar"
      className={cn("relative flex min-w-0 flex-1 items-center", className)}
    >
      <div
        data-slot="address-box"
        className={cn(
          "flex h-7 w-full min-w-0 items-center rounded-ui-control border border-ui-accent/70 bg-black/8 px-2.5 dark:bg-white/12",
          boxClassName
        )}
      >
        <InlineCompletionInput
          ref={field.inputRef}
          type="text"
          value={field.draft}
          completion={field.inlineCompletion}
          onAcceptCompletion={field.acceptCompletion}
          ghostClassName={ghostClassName}
          onChange={(e) => field.setDraft(e.target.value)}
          onBlur={field.close}
          onKeyDown={field.onKeyDown}
          role="combobox"
          aria-expanded={field.suggestions.length > 0}
          aria-autocomplete="both"
          aria-label={label}
          placeholder={placeholder}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className={cn("text-ui-body leading-normal", inputClassName)}
        />
      </div>
      <AddressSuggestionList
        anchor={field.input?.closest<HTMLElement>("[data-slot=address-box]") ?? field.input}
        items={field.suggestions}
        selected={field.selected}
        heading={suggestionsHeading}
        label={suggestionsLabel}
        onPick={field.pick}
        onHover={field.setSelected}
      />
    </form>
  );
}

function BoxedAddressBar({
  field,
  label,
  placeholder,
  suggestionsLabel,
  suggestionsHeading,
  className,
  boxClassName,
  inputClassName,
  ghostClassName,
  leading,
  trailing,
  children,
}: Omit<React.ComponentProps<typeof AddressBar>, "boxed">) {
  return (
    <form
      onSubmit={field.onSubmit}
      data-window-no-drag
      data-slot="address-bar"
      className={cn("relative flex min-w-0 flex-1 items-center", className)}
    >
      <div
        data-slot="address-box"
        className={cn(
          // As tall as the header's buttons; what sits inside is square and full height.
          "flex h-ui-toolbar w-full min-w-0 items-center rounded-ui-control border pr-0 transition-colors",
          !leading && "pl-2.5",
          field.editing
            ? "border-ui-accent/70 bg-black/8 dark:bg-white/12"
            : "border-transparent bg-black/5 hover-fill:bg-black/8 dark:bg-white/6 dark:hover-fill:bg-white/10",
          boxClassName
        )}
      >
        {leading && (
          <span className="flex aspect-square h-full shrink-0 items-center justify-center opacity-70 [&>*]:max-h-full">
            {leading}
          </span>
        )}
        {field.editing ? (
          <InlineCompletionInput
            ref={field.inputRef}
            type="text"
            value={field.draft}
            completion={field.inlineCompletion}
            onAcceptCompletion={field.acceptCompletion}
            ghostClassName={ghostClassName}
            onChange={(e) => field.setDraft(e.target.value)}
            onBlur={field.close}
            onKeyDown={field.onKeyDown}
            role="combobox"
            aria-expanded={field.suggestions.length > 0}
            aria-autocomplete="both"
            aria-label={label}
            placeholder={placeholder}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className={cn("text-ui-body leading-normal", inputClassName)}
          />
        ) : (
          <button
            type="button"
            aria-label={label}
            onClick={field.open}
            className="flex h-full min-w-0 flex-1 cursor-text items-center truncate text-left text-ui-body"
          >
            <span className="truncate">{children}</span>
          </button>
        )}
        {trailing && (
          <span className="flex h-full shrink-0 items-stretch [&>button]:aspect-square [&>button]:h-full [&>button]:w-auto [&>button]:rounded-none [&>button]:rounded-r-[calc(var(--ui-radius-control)-1px)]">
            {trailing}
          </span>
        )}
      </div>
      {field.editing && (
        <AddressSuggestionList
          anchor={field.input?.closest<HTMLElement>("[data-slot=address-box]") ?? field.input}
          items={field.suggestions}
          selected={field.selected}
          heading={suggestionsHeading}
          label={suggestionsLabel}
          onPick={field.pick}
          onHover={field.setSelected}
        />
      )}
    </form>
  );
}
