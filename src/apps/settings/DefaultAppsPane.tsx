import * as React from "react";
import {
  GroupedForm,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
} from "@/ui/components/ui/grouped-form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/components/ui/select";
import { useApps } from "@/ui/context/DesktopStateContext";
import { usePiloti } from "@/platform/shared/piloti";
import {
  loadMimeAppsConfig,
  resolveAppsForMime,
  setDefaultMimeApp,
  type MimeAppsConfig,
} from "@/core/xdg/xdg-mimeapps";
import { _ } from "@/core/util/i18n";

/** What a choice here covers: the first type picks the apps offered, all get the choice. */
const KINDS: readonly { title: string; types: readonly [string, ...string[]] }[] = [
  { title: "Web", types: ["x-scheme-handler/https", "x-scheme-handler/http", "text/html"] },
  { title: "Mail", types: ["x-scheme-handler/mailto"] },
  { title: "Files", types: ["inode/directory"] },
  { title: "Text", types: ["text/plain"] },
  { title: "Images", types: ["image/png", "image/jpeg", "image/gif", "image/webp"] },
  { title: "PDF", types: ["application/pdf"] },
  { title: "Music", types: ["audio/mpeg", "audio/flac", "audio/ogg", "audio/x-wav", "audio/mp4"] },
  { title: "Videos", types: ["video/mp4", "video/webm", "video/x-matroska"] },
];

export function DefaultAppsPane() {
  const piloti = usePiloti();
  const { installedXdgApps, getAppIconUrl } = useApps();
  const icon = (desktopId: string) => {
    const url = getAppIconUrl(installedXdgApps.find((a) => a.desktopId === desktopId)?.icon ?? desktopId);
    return url ? <img src={url} alt="" className="size-4 shrink-0" /> : null;
  };
  const [config, setConfig] = React.useState<MimeAppsConfig>();

  const reload = React.useCallback(() => loadMimeAppsConfig(piloti).then(setConfig), [piloti]);
  React.useEffect(() => void reload(), [reload]);

  const choose = async (types: readonly string[], desktopId: string) => {
    // One at a time: each rewrites the same file.
    for (const type of types) await setDefaultMimeApp(piloti, type, desktopId);
    await reload();
  };

  if (!config) return null;
  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormGroup>
          {KINDS.map(({ title, types }) => {
            const options = resolveAppsForMime(types[0], config, installedXdgApps);
            const items = options.map((o) => ({ value: o.desktopId, label: o.entry?.name ?? _(o.label) }));
            const current = options.find((o) => o.isDefault)?.desktopId ?? "";
            return (
              <GroupedFormRow key={title}>
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{_(title)}</GroupedFormRowTitle>
                </GroupedFormRowLabel>
                <GroupedFormRowControl>
                  <Select
                    value={current}
                    items={items}
                    disabled={items.length === 0}
                    onValueChange={(id) => id && void choose(types, String(id))}
                  >
                    <SelectTrigger variant="borderless" aria-label={_(title)}>
                      {icon(current)}
                      <SelectValue placeholder={_("None installed")} />
                    </SelectTrigger>
                    <SelectContent>
                      {items.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {icon(item.value)}
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </GroupedFormRowControl>
              </GroupedFormRow>
            );
          })}
        </GroupedFormGroup>
      </GroupedFormSection>
    </GroupedForm>
  );
}
