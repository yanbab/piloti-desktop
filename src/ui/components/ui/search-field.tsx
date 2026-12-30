import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { ListFilterIcon } from "lucide-react";
import { SearchIcon, XIcon } from "@/ui/components/ui/symbols";
import { _ } from "@/core/util/i18n";

import { cn } from "@/core/util/utils"

// A search entry field with a magnifying glass icon.
// `default` sits in content, `glass` matches toolbar capsules and `filled`
// is the sidebar search field of System Settings. FilterField has the same
// styles with a filter symbol, for narrowing a list in place.
const searchFieldVariants = cva(
  "group/search-field relative flex min-w-0 shrink-0 items-center gap-0.5 rounded-full text-ui-body text-ui-label has-[input:focus-visible]:ui-focus-ring has-[input:disabled]:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-ui-field shadow-[0_0_0_1px_var(--ui-field-border)]",
        glass: "ui-glass",
        filled:
          "bg-ui-fill-primary shadow-[0_0_0_1px_rgb(0_0_0/0.04)] dark:bg-white/13 dark:shadow-[0_0_0_1px_rgb(0_0_0/0.5)]",
      },
      size: {
        sm: "h-5 pl-1.5 text-ui-small [&_[data-slot=search-field-icon]]:size-3",
        default: "h-6 pl-2 [&_[data-slot=search-field-icon]]:size-3.5",
        lg: "h-7 pl-[9px] [&_[data-slot=search-field-icon]]:size-[15px]",
        xl: "h-9 pl-3 [&_[data-slot=search-field-icon]]:size-4",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

type SearchFieldProps = Omit<React.ComponentProps<"input">, "size"> &
  VariantProps<typeof searchFieldVariants>

const setNativeValue = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value)
  input.dispatchEvent(new Event("input", { bubbles: true }))
}

function Field({
  className,
  variant = "default",
  size = "default",
  icon: Icon,
  onKeyDown,
  ref,
  ...props
}: SearchFieldProps & { icon: typeof SearchIcon }) {
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const setRef = React.useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node
      if (typeof ref === "function") ref(node)
      else if (ref) ref.current = node
    },
    [ref]
  )
  // Typed text, whether the field is controlled or not.
  const [typed, setTyped] = React.useState(() => String(props.value ?? props.defaultValue ?? "").length > 0)
  const hasText = props.value !== undefined ? String(props.value).length > 0 : typed
  return (
    <div
      data-slot="search-field"
      data-size={size}
      className={cn(searchFieldVariants({ variant, size }), className)}
    >
      <Icon
        data-slot="search-field-icon"
        aria-hidden="true"
        className="pointer-events-none shrink-0 text-ui-label-secondary"
        strokeWidth={2.25}
      />
      <input
        ref={setRef}
        type="search"
        data-slot="search-field-input"
        onKeyDown={(e) => {
          if (e.key === "Escape" && e.currentTarget.value.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            setNativeValue(e.currentTarget, "");
            return;
          }
          onKeyDown?.(e);
        }}
        className="h-full w-full min-w-0 bg-transparent pl-1 text-[1em] font-medium text-ui-label outline-none placeholder:text-ui-label-secondary dark:placeholder:text-white/50 [&::-webkit-search-cancel-button]:hidden"
        {...props}
        onChange={(e) => {
          setTyped(e.target.value.length > 0)
          props.onChange?.(e)
        }}
      />
      {hasText && !props.disabled ? (
        <button
          type="button"
          data-slot="search-field-clear"
          aria-label={_("Clear search")}
          title={_("Clear search")}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (inputRef.current) {
              setNativeValue(inputRef.current, "")
              inputRef.current.focus()
            }
          }}
          className="mr-1 flex size-4 shrink-0 items-center justify-center rounded-full bg-black/12 text-ui-label-secondary hover:bg-black/20 dark:bg-white/18 dark:hover:bg-white/28"
        >
          <XIcon className="size-2.5" strokeWidth={2.5} />
        </button>
      ) : (
        <span className="w-2 shrink-0" aria-hidden="true" />
      )}
    </div>
  )
}

function SearchField({ placeholder = "Search", ...props }: SearchFieldProps) {
  return <Field icon={SearchIcon} placeholder={placeholder} {...props} />
}

// Narrows what a list shows as you type, like the field under Xcode's
// navigator or Mail's mailbox list.
function FilterField({ placeholder = "Filter", ...props }: SearchFieldProps) {
  return <Field icon={ListFilterIcon} placeholder={placeholder} {...props} />
}

export { FilterField, SearchField, searchFieldVariants }
