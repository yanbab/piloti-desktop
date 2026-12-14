/**
 * Install, or a split button when another source has the same app: the main
 * part installs from the entry's own source, the arrow chooses one.
 */
import type { PackageEntry } from "@/core/ports/package-source";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { SplitButton } from "@/ui/components/ui/split-button";

export function InstallButton({
  entry,
  alternatives,
  sourceName,
  onInstall,
  size,
  className,
}: {
  entry: PackageEntry;
  /** The same app in other sources. */
  alternatives: readonly PackageEntry[];
  sourceName: (entry: PackageEntry) => string;
  onInstall: (entry: PackageEntry) => void;
  size?: "sm";
  className?: string;
}) {
  if (alternatives.length === 0) {
    return (
      <Button type="button" size={size} className={className} onClick={() => onInstall(entry)}>
        {_("Install")}
      </Button>
    );
  }
  return (
    <SplitButton
      size={size}
      className={className}
      title={_("Install from %s", sourceName(entry))}
      menuLabel={_("Choose where to install from")}
      onClick={() => onInstall(entry)}
      choices={[entry, ...alternatives].map((choice) => ({
        key: `${choice.source}:${choice.id}`,
        label: _("Install from %s", sourceName(choice)),
        detail: choice.id,
        onSelect: () => onInstall(choice),
      }))}
    >
      {_("Install")}
    </SplitButton>
  );
}
