import * as React from "react";
import { Button } from "@/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/ui/components/ui/dialog";
import {
  GroupedForm,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";
import { Input } from "@/ui/components/ui/input";
import { Segmented } from "@/ui/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/components/ui/select";
import { CheckIcon, PlusIcon, Trash2Icon } from "@/ui/components/ui/symbols";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { changeKeymap, keymapName, type KeymapEntry } from "@/core/keyboard/keymaps";
import {
  isListedKeyboard,
  keyboardDescription,
  type XkbChoice,
  type XkbRules,
} from "@/core/keyboard/xkb-rules";
import { _ } from "@/core/util/i18n";
import { usePiloti } from "@/platform/shared/piloti";
import { selectKeymap, useKeymaps } from "@/ui/hooks/keyboard";
import { saveKeymaps, useKeyboardConfig, useXkbRules } from "@/ui/hooks/use-keyboard-config";
import { useSystemKeyboard } from "@/ui/hooks/use-system-keyboard";

/** A menu cannot hold an empty value: the default variant or model. */
const DEFAULT = "-";

/** One row with a pop-up menu of xkb choices. */
function ChoiceRow({
  title,
  value,
  choices,
  defaultLabel,
  onChange,
}: {
  title: string;
  value: string;
  choices: readonly XkbChoice[];
  /** Adds a first item standing for the empty value. */
  defaultLabel?: string;
  onChange: (value: string) => void;
}) {
  const selected = choices.find((c) => c.id === value);
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{title}</GroupedFormRowTitle>
      </GroupedFormRowLabel>
      <GroupedFormRowControl>
        <Select
          value={value || DEFAULT}
          onValueChange={(next) => onChange(next === DEFAULT ? "" : String(next))}
        >
          <SelectTrigger aria-label={title}>
            <SelectValue>
              {selected ? _(selected.description) : value || defaultLabel}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-[min(var(--available-height),20rem)]">
            {defaultLabel && <SelectItem value={DEFAULT}>{defaultLabel}</SelectItem>}
            {choices.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {_(c.description)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}

function AddKeyboardDialog({
  rules,
  open,
  onClose,
  onAdd,
}: {
  rules: XkbRules;
  open: boolean;
  onClose: () => void;
  onAdd: (layout: string, variant: string) => void;
}) {
  const [layout, setLayout] = React.useState("us");
  const [variant, setVariant] = React.useState("");
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{_("Add Input Source")}</DialogTitle>
        </DialogHeader>
        <GroupedForm className="p-0">
          <GroupedFormGroup>
            <ChoiceRow
              title={_("Layout")}
              value={layout}
              choices={rules.layouts}
              onChange={(next) => {
                setLayout(next);
                setVariant("");
              }}
            />
            <ChoiceRow
              title={_("Variant")}
              value={variant}
              choices={rules.variants[layout] ?? []}
              defaultLabel={_("Default")}
              onChange={setVariant}
            />
          </GroupedFormGroup>
        </GroupedForm>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {_("Cancel")}
          </Button>
          <Button onClick={() => onAdd(layout, variant)}>{_("Add")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function KeyboardPane() {
  const piloti = usePiloti();
  const settings = useDesktopSettings(["computerModel", "keyboardLayout"]);
  const updateSettings = useUpdateSettings();
  const live = useKeymaps();
  const { keymaps, failed } = useKeyboardConfig();
  const rules = useXkbRules();
  const system = useSystemKeyboard();
  const syncSystem = system.sync;
  const [adding, setAdding] = React.useState(false);
  // A keymap to switch to once the compositor has read the new config.
  const [pending, setPending] = React.useState("");

  const wanted = pending || live.active || settings.keyboardLayout;
  const found = keymaps?.findIndex((km) => km.name === wanted) ?? -1;
  const index = Math.max(found, 0);
  const current: KeymapEntry | undefined = keymaps?.[index];

  const typeOn = React.useCallback(
    (name: string) => {
      selectKeymap(piloti, name);
      updateSettings({ keyboardLayout: name });
      if (keymaps) syncSystem(keymaps, name);
    },
    [piloti, updateSettings, keymaps, syncSystem],
  );

  React.useEffect(() => {
    // Without a compositor (the demo) there is nothing to wait for.
    if (!pending || (live.keymaps.length > 0 && !live.keymaps.some((km) => km.name === pending))) return;
    typeOn(pending);
    setPending("");
  }, [pending, live, typeOn]);

  /** Saves the list and types on `name` once it is applied. */
  const apply = (next: KeymapEntry[], name: string) => {
    setPending(name);
    void saveKeymaps(piloti, next);
  };

  const change = (fields: Parameters<typeof changeKeymap>[2]) => {
    if (!keymaps) return;
    const next = changeKeymap(keymaps, index, fields);
    apply(next, next[index].name);
  };

  const remove = (at: number) => {
    if (!keymaps || keymaps.length < 2) return;
    const next = keymaps.filter((_km, i) => i !== at);
    apply(next, at === index ? next[0].name : keymaps[index].name);
  };

  const add = (layout: string, variant: string) => {
    setAdding(false);
    if (!keymaps) return;
    const same = keymaps.find((km) => km.layout === layout && km.variant === variant);
    if (same) return typeOn(same.name);
    const name = keymapName(layout, variant, keymaps);
    apply([...keymaps, { name, layout, variant, model: "" }], name);
  };

  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Input Sources")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {failed && (
            <GroupedFormRow>
              <GroupedFormRowDescription>
                {_("Could not read or write ~/.config/piloti/domicile.json.")}
              </GroupedFormRowDescription>
            </GroupedFormRow>
          )}
          {system.failed && (
            <GroupedFormRow>
              <GroupedFormRowDescription>
                {_("The system keyboard was not changed.")}
              </GroupedFormRowDescription>
            </GroupedFormRow>
          )}
          {keymaps?.map((km, at) => {
            const label = _(keyboardDescription(rules, km.layout, km.variant));
            return (
              <GroupedFormRow key={km.name}>
                <button
                  type="button"
                  aria-pressed={at === index}
                  className="flex min-w-0 flex-1 cursor-default items-center gap-2 text-left outline-none focus-visible:ui-focus-ring"
                  onClick={() => typeOn(km.name)}
                >
                  <CheckIcon className={at === index ? "size-4 shrink-0" : "invisible size-4 shrink-0"} />
                  <GroupedFormRowLabel>
                    <GroupedFormRowTitle>{label}</GroupedFormRowTitle>
                    {rules && !isListedKeyboard(rules, km.layout, km.variant, km.model) && (
                      <GroupedFormRowDescription>
                        {_("Not in the system's keyboard list.")}
                      </GroupedFormRowDescription>
                    )}
                  </GroupedFormRowLabel>
                </button>
                <GroupedFormRowControl>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`${_("Remove")} ${label}`}
                    disabled={keymaps.length < 2}
                    onClick={() => remove(at)}
                  >
                    <Trash2Icon className="size-4" />
                  </Button>
                </GroupedFormRowControl>
              </GroupedFormRow>
            );
          })}
          <GroupedFormRow>
            <Button variant="ghost" disabled={!keymaps || !rules} onClick={() => setAdding(true)}>
              <PlusIcon className="size-4" />
              {_("Add Input Source…")}
            </Button>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      {current && rules && (
        <GroupedFormSection>
          <GroupedFormSectionTitle>{_("Selected Keyboard")}</GroupedFormSectionTitle>
          <GroupedFormGroup>
            <ChoiceRow
              title={_("Layout")}
              value={current.layout}
              choices={rules.layouts}
              onChange={(layout) => change({ layout })}
            />
            <ChoiceRow
              title={_("Variant")}
              value={current.variant}
              choices={rules.variants[current.layout] ?? []}
              defaultLabel={_("Default")}
              onChange={(variant) => change({ variant })}
            />
            <ChoiceRow
              title={_("Model")}
              value={current.model}
              choices={rules.models}
              defaultLabel={_("Default")}
              onChange={(model) => change({ model })}
            />
            <GroupedFormRow>
              <Input
                className="w-full"
                aria-label={_("Test the keyboard")}
                placeholder={_("Type here to test the keyboard")}
                spellCheck={false}
                autoComplete="off"
              />
            </GroupedFormRow>
          </GroupedFormGroup>
        </GroupedFormSection>
      )}

      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Shortcut keys")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Segmented
                value={settings.computerModel}
                onChange={(computerModel) => updateSettings({ computerModel })}
                options={[
                  { id: "pc", label: "PC" },
                  { id: "mac", label: "Mac" },
                ]}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      {rules && (
        <AddKeyboardDialog rules={rules} open={adding} onClose={() => setAdding(false)} onAdd={add} />
      )}
    </GroupedForm>
  );
}
