import * as React from "react";
import { APP_CATALOG } from "@/core/data/catalog";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import type { MimeAppOption } from "@/core/xdg/xdg-mimeapps";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import { Button } from "@/ui/components/ui/button";
import { Checkbox } from "@/ui/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/ui/components/ui/dialog";
import { Input } from "@/ui/components/ui/input";

export function OpenWithDialog({
  itemName,
  mime,
  options,
  selectedId,
  onSelectId,
  alwaysOpenWith,
  onAlwaysOpenWithChange,
  getAppIconUrl,
  onConfirm,
  onClose,
}: {
  itemName: string;
  mime: string;
  options: readonly MimeAppOption[];
  selectedId: string;
  onSelectId: (id: string) => void;
  alwaysOpenWith: boolean;
  onAlwaysOpenWithChange: (checked: boolean) => void;
  getAppIconUrl: (id: string) => string | undefined;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = React.useState("");
  const filtered = React.useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.appId.toLowerCase().includes(q),
    );
  }, [options, filter]);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{_("Open With")}</DialogTitle>
          <DialogDescription className="truncate">
            {itemName} ({mime})
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2.5">
          <Input
            autoFocus
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={_("Filter applications…")}
          />
          <div className="max-h-56 overflow-y-auto rounded-ui-control border border-ui-separator p-1">
            {filtered.map((appOpt) => {
              const catApp = APP_CATALOG.find(
                (a) => a.id === (appOpt.builtinAppId ?? appOpt.appId),
              );
              const iconUrl = getAppIconUrl(catApp?.id ?? appOpt.entry?.appId ?? appOpt.appId);
              const selected = selectedId === appOpt.desktopId;
              return (
                <button
                  key={appOpt.desktopId}
                  type="button"
                  onClick={() => onSelectId(appOpt.desktopId)}
                  onDoubleClick={() => {
                    onSelectId(appOpt.desktopId);
                    onConfirm();
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-ui-control px-2 py-1.5 text-left text-ui-body",
                    selected
                      ? "bg-ui-accent text-white"
                      : "hover:bg-black/6 dark:hover:bg-white/8",
                  )}
                >
                  <AppSquircleIcon
                    iconName={catApp?.iconName}
                    iconUrl={iconUrl}
                    squircle={false}
                    className="size-4 shrink-0"
                    glyphClassName="size-4"
                  />
                  <span className="truncate">{_(catApp?.name ?? appOpt.label)}</span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="py-4 text-center text-ui-small text-ui-label-secondary">
                {_("No matching applications.")}
              </div>
            )}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-ui-small">
            <Checkbox
              checked={alwaysOpenWith}
              onCheckedChange={(v) => onAlwaysOpenWithChange(Boolean(v))}
            />
            <span>{_("Always open with this application")}</span>
          </label>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {_("Cancel")}
          </Button>
          <Button disabled={!selectedId} onClick={onConfirm}>
            {_("Open")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

