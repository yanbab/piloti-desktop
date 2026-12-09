import { GLOBAL_SHORTCUTS } from "@/core/windows/global-shortcut-list";
import { formatMenuShortcut } from "@/core/windows/menu-shortcuts";
import { _ } from "@/core/util/i18n";
import {
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";

/** The global shortcuts, written as this computer's keys are labelled. */
export function ShortcutsSection({ model }: { model: "mac" | "pc" }) {
  return (
    <>
      {GLOBAL_SHORTCUTS.map((group) => (
        <GroupedFormSection key={group.title}>
          <GroupedFormSectionTitle>{_(group.title)}</GroupedFormSectionTitle>
          <GroupedFormGroup>
            {group.items.map(([label, ...keys]) => (
              <GroupedFormRow key={label}>
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{_(label)}</GroupedFormRowTitle>
                </GroupedFormRowLabel>
                <GroupedFormRowControl>
                  <span className="opacity-60">{keys.map((k) => formatMenuShortcut(k, model)).join("  ·  ")}</span>
                </GroupedFormRowControl>
              </GroupedFormRow>
            ))}
          </GroupedFormGroup>
        </GroupedFormSection>
      ))}
    </>
  );
}
