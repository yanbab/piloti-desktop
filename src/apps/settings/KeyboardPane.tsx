import * as React from "react";
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ShortcutsSection } from "@/apps/settings/ShortcutsSection";
import { showKeyboardLayout } from "@/platform/shared/system-commands";
import { DndKitDragSession } from "@/ui/dnd/dnd-kit-session";
import { DRAG_THRESHOLD } from "@/ui/fx/drag-feedback";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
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
import { Segmented } from "@/ui/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/components/ui/select";
import { Input } from "@/ui/components/ui/input";
import { CheckIcon, EyeIcon, PlusIcon, Trash2Icon } from "@/ui/components/ui/symbols";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { keymapName, type KeymapEntry } from "@/core/keyboard/keymaps";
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

function KeymapRow({
  id,
  label,
  unlisted,
  selected,
  removable,
  showable,
  onSelect,
  onShow,
  onRemove,
}: {
  id: string;
  label: string;
  unlisted: boolean;
  selected: boolean;
  removable: boolean;
  showable: boolean;
  onSelect: () => void;
  onShow: () => void;
  onRemove: () => void;
}) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id });
  return (
    <GroupedFormRow
      ref={setNodeRef}
      {...listeners}
      style={{
        transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined,
        transition,
        position: "relative",
        zIndex: isDragging ? 1 : undefined,
      }}
    >
      <button
        type="button"
        aria-pressed={selected}
        className="flex min-w-0 flex-1 cursor-default items-center gap-2 text-left outline-none focus-visible:ui-focus-ring"
        onClick={onSelect}
      >
        <CheckIcon className={selected ? "size-4 shrink-0" : "invisible size-4 shrink-0"} />
        <GroupedFormRowLabel>
          <GroupedFormRowTitle>{label}</GroupedFormRowTitle>
          {unlisted && (
            <GroupedFormRowDescription>{_("Not in the system's keyboard list.")}</GroupedFormRowDescription>
          )}
        </GroupedFormRowLabel>
      </button>
      <GroupedFormRowControl className="gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${_("Show Keyboard Layout")}: ${label}`}
          title={_("Show Keyboard Layout")}
          disabled={!showable}
          onClick={onShow}
        >
          <EyeIcon className="size-4" />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={`${_("Remove")} ${label}`} disabled={!removable} onClick={onRemove}>
          <Trash2Icon className="size-4" />
        </Button>
      </GroupedFormRowControl>
    </GroupedFormRow>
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
  const [noViewer, setNoViewer] = React.useState(false);
  const { systemServices } = useCapabilities();
  // A keymap to switch to once the compositor has read the new config.
  const [pending, setPending] = React.useState("");

  const wanted = pending || live.active || settings.keyboardLayout;
  const found = keymaps?.findIndex((km) => km.name === wanted) ?? -1;
  const index = Math.max(found, 0);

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

  const remove = (at: number) => {
    if (!keymaps || keymaps.length < 2) return;
    const next = keymaps.filter((_km, i) => i !== at);
    apply(next, at === index ? next[0]!.name : keymaps[index]!.name);
  };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: DRAG_THRESHOLD } }));
  const reorder = ({ active, over }: DragEndEvent) => {
    if (!keymaps || !over || active.id === over.id) return;
    const from = keymaps.findIndex((km) => km.name === active.id);
    const to = keymaps.findIndex((km) => km.name === over.id);
    if (from < 0 || to < 0) return;
    apply(arrayMove(keymaps, from, to), keymaps[index]!.name);
  };

  const add = (layout: string, variant: string) => {
    setAdding(false);
    if (!keymaps) return;
    const same = keymaps.find((km) => km.layout === layout && km.variant === variant);
    if (same) return typeOn(same.name);
    const name = keymapName(layout, variant, keymaps);
    apply([...keymaps, { name, layout, variant, model: "" }], name);
  };

  /** Changes the keyboard in use in place, as the installer does. */
  const current = keymaps?.[index];
  const change = (layout: string, variant: string) => {
    if (!keymaps || !current) return;
    if (layout === current.layout && variant === current.variant) return;
    const others = keymaps.filter((_km, i) => i !== index);
    const same = others.find((km) => km.layout === layout && km.variant === variant);
    if (same) return typeOn(same.name);
    const name = keymapName(layout, variant, others);
    apply(keymaps.map((km, i) => (i === index ? { ...km, name, layout, variant } : km)), name);
  };

  return (
    <GroupedForm>
      {current && rules && (
        <GroupedFormSection>
          <GroupedFormGroup>
            <ChoiceRow title={_("Layout")} value={current.layout} choices={rules.layouts} onChange={(layout) => change(layout, "")} />
            {(rules.variants[current.layout]?.length ?? 0) > 0 && (
              <ChoiceRow
                title={_("Variant")}
                value={current.variant}
                choices={rules.variants[current.layout] ?? []}
                defaultLabel={_("Default")}
                onChange={(variant) => change(current.layout, variant)}
              />
            )}
            <GroupedFormRow>
              <GroupedFormRowLabel>
                <GroupedFormRowTitle>{_("Try it here")}</GroupedFormRowTitle>
              </GroupedFormRowLabel>
              <GroupedFormRowControl>
                <Input className="w-56" placeholder={_("Type to test the keyboard")} />
              </GroupedFormRowControl>
            </GroupedFormRow>
          </GroupedFormGroup>
        </GroupedFormSection>
      )}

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
          {keymaps && (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorder}>
              <DndKitDragSession />
              <SortableContext items={keymaps.map((km) => km.name)} strategy={verticalListSortingStrategy}>
                {keymaps.map((km, at) => (
                  <KeymapRow
                    key={km.name}
                    id={km.name}
                    label={_(keyboardDescription(rules, km.layout, km.variant))}
                    unlisted={Boolean(rules && !isListedKeyboard(rules, km.layout, km.variant, km.model))}
                    selected={at === index}
                    removable={keymaps.length > 1}
                    showable={systemServices}
                    onSelect={() => typeOn(km.name)}
                    onShow={() => void showKeyboardLayout(piloti, km.layout, km.variant).then((ok) => setNoViewer(!ok))}
                    onRemove={() => remove(at)}
                  />
                ))}
              </SortableContext>
            </DndContext>
          )}
          {noViewer && (
            <GroupedFormRow>
              <GroupedFormRowDescription>{_("Install tecla to show the keyboard layout.")}</GroupedFormRowDescription>
            </GroupedFormRow>
          )}
          <button
            type="button"
            data-slot="grouped-form-row"
            className="ui-form-row"
            disabled={!keymaps || !rules}
            onClick={() => setAdding(true)}
          >
            <span className="flex items-center gap-2">
              <PlusIcon className="size-4 shrink-0" />
              <GroupedFormRowTitle>{_("Add Input Source…")}</GroupedFormRowTitle>
            </span>
          </button>
        </GroupedFormGroup>
      </GroupedFormSection>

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

      <ShortcutsSection model={settings.computerModel === "mac" ? "mac" : "pc"} />

      {rules && (
        <AddKeyboardDialog rules={rules} open={adding} onClose={() => setAdding(false)} onAdd={add} />
      )}
    </GroupedForm>
  );
}
