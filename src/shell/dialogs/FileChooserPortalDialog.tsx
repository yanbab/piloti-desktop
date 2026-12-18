import * as React from "react";
import { VFS_HOME } from "@/core/state/vfs-home";
import { useVfsList } from "@/ui/hooks/use-vfs";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { usePiloti } from "@/platform/shared/piloti";
import {
  FileChooserMode,
  PortalAnswer,
  PortalKind,
  type PortalRequest,
} from "@domicile-desktop/sdk/portal";
import { EyeIcon, EyeOffIcon, FileIcon, FolderIcon } from "@/ui/components/ui/symbols";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { useChooserPlaces } from "@/shell/dialogs/use-chooser-places";
import { AddressBar } from "@/ui/components/address-bar/AddressBar";
import { useAddressField } from "@/ui/components/address-bar/use-address-field";
import { classifyAddressInput, tildePath } from "@/core/address/input";
import { pathSuggestions } from "@/core/address/path-suggestions";
import { ModalSheet } from "@/ui/components/ui/modal-sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/components/ui/select";
import { cn } from "@/core/util/utils";

export function FileChooserPortalDialog({
  request,
  onAnswer,
}: {
  request: Extract<PortalRequest, { kind: PortalKind.FileChooser }>;
  onAnswer: (ans: PortalAnswer) => void;
}) {
  const { realFilesystem } = useCapabilities();
  const body = request.body;
  const startDir = body.currentFolder || body.home || `${VFS_HOME}`;
  const [cwd, setCwd] = React.useState(startDir);
  const [selectedPaths, setSelectedPaths] = React.useState<string[]>([]);
  const [saveName, setSaveName] = React.useState(body.currentName ?? "");
  const [showHidden, setShowHidden] = React.useState(false);
  const [filterIdx, setFilterIdx] = React.useState<number>(
    body.currentFilter ?? 0
  );
  const [choiceValues, setChoiceValues] = React.useState<Record<string, string>>(
    () =>
      Object.fromEntries(body.choices.map((c) => [c.id, c.initial]))
  );

  const listing = useVfsList(cwd).data;
  const entries = React.useMemo(
    () =>
      (listing ?? [])
        .filter((e) => showHidden || !e.name.startsWith("."))
        .map((e) => ({ name: e.name, path: e.path, isDir: e.kind === "directory" })),
    [listing, showHidden],
  );

  const activeFilter = body.filters[filterIdx];
  const visibleEntries = React.useMemo(() => {
    const sorted = [...entries].sort((a, b) =>
      a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : a.name.localeCompare(b.name)
    );
    if (body.directory) return sorted.filter((e) => e.isDir);
    if (!activeFilter || activeFilter.extensions.length === 0) return sorted;
    return sorted.filter(
      (e) =>
        e.isDir ||
        activeFilter.extensions.some((ext) =>
          e.name.toLowerCase().endsWith(`.${ext.toLowerCase()}`)
        )
    );
  }, [activeFilter, body.directory, entries]);

  const canConfirm =
    body.mode === FileChooserMode.Save
      ? saveName.trim().length > 0
      : body.mode === FileChooserMode.SaveFiles || body.directory
        ? true
        : selectedPaths.length > 0;

  const confirm = () => {
    let paths: string[];
    if (body.mode === FileChooserMode.Save) {
      paths = [`${cwd.replace(/\/$/, "")}/${saveName.trim()}`];
    } else if (body.mode === FileChooserMode.SaveFiles) {
      paths = [selectedPaths[0] ?? cwd];
    } else if (body.directory) {
      paths = selectedPaths.length > 0 ? selectedPaths : [cwd];
    } else {
      paths = selectedPaths;
    }
    onAnswer(
      PortalAnswer.FileChooser({
        paths,
        currentFilter: body.filters.length > 0 ? filterIdx : undefined,
        choices: new Map(Object.entries(choiceValues)),
      })
    );
  };

  const homeBase = (body.home || `${VFS_HOME}`).replace(/\/$/, "");
  const { places, resolve: resolvePlace } = useChooserPlaces(homeBase);

  const goTo = (path: string) => {
    setCwd(path);
    setSelectedPaths([]);
  };
  // The address bar, as in Folders: a folder opens, a file is picked.
  const piloti = usePiloti();
  const addressField = useAddressField({
    value: tildePath(cwd, homeBase),
    suggest: (draft, untouched) => (untouched ? [] : pathSuggestions(draft, piloti.vfs, homeBase)),
    enterCompletes: false,
    onSubmit: ({ suggestion, text }) => {
      const typed = suggestion?.target.kind === "path" ? suggestion.target.path : null;
      const input = typed ? { kind: "path" as const, path: typed } : classifyAddressInput(text.trim(), homeBase);
      if (input.kind !== "path") return;
      void piloti.vfs.stat(input.path).catch(() => null).then((stat) => {
        if (!stat) return;
        if (stat.kind === "directory") {
          goTo(input.path);
          return;
        }
        const parent = input.path.slice(0, input.path.lastIndexOf("/")) || "/";
        setCwd(parent);
        if (body.mode === FileChooserMode.Save) setSaveName(input.path.slice(parent.length + 1));
        else setSelectedPaths([input.path]);
      });
    },
  });

  return (
    <ModalSheet
      scope="portal"
      size="xl"
      onDismiss={() => onAnswer(PortalAnswer.Canceled())}
    >
        <div className="flex items-center justify-between gap-2 border-b border-ui-separator px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-ui-body font-bold">
              {body.title ||
                (body.mode === FileChooserMode.Save
                  ? _("Save File")
                  : body.mode === FileChooserMode.SaveFiles
                    ? _("Save Files")
                    : body.directory
                      ? _("Select Folder")
                      : _("Open File"))}
            </h3>
            <AddressBar
              boxed
              field={addressField}
              label={_("Folder path")}
              suggestionsLabel={_("Folders")}
              className="mt-1.5"
              inputClassName="font-mono"
              leading={<FolderIcon className="size-4" />}
            >
              <span className="truncate font-mono text-ui-small">{tildePath(cwd, homeBase)}</span>
            </AddressBar>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              size="sm"
              variant={showHidden ? "default" : "secondary"}
              onClick={() => setShowHidden((v) => !v)}
              title={_("Toggle hidden files")}
            >
              {showHidden ? (
                <EyeIcon className="size-3.5" />
              ) : (
                <EyeOffIcon className="size-3.5" />
              )}
            </Button>
            {cwd !== "/" && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const parent = cwd.slice(0, cwd.lastIndexOf("/")) || "/";
                  setCwd(parent);
                  setSelectedPaths([]);
                }}
              >
                {_("Up")}
              </Button>
            )}
          </div>
        </div>

        <div className="flex min-h-[260px] flex-1 overflow-hidden">
          <aside className="w-36 shrink-0 space-y-1 border-r border-ui-separator p-2">
            {places.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => void resolvePlace(p).then((path) => path && goTo(path))}
                className={cn(
                  "flex w-full items-center gap-2 rounded-ui-control px-2.5 py-1.5 text-left text-ui-body transition-colors",
                  cwd === p.path
                    ? "bg-ui-accent text-white"
                    : "hover-fill:bg-black/6 dark:hover-fill:bg-white/10"
                )}
              >
                <FolderIcon className="size-3.5 shrink-0" />
                <span className="truncate">{p.label}</span>
              </button>
            ))}
          </aside>

          <div className="flex-1 overflow-y-auto p-2">
            {visibleEntries.length === 0 ? (
              <div className="py-12 text-center text-ui-small text-ui-label-secondary">
                {_("Empty folder")}
              </div>
            ) : (
              <div className="space-y-0.5">
                {visibleEntries.map((entry) => {
                  const selected = selectedPaths.includes(entry.path);
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => {
                        if (entry.isDir && !body.directory) {
                          setCwd(entry.path);
                          setSelectedPaths([]);
                          return;
                        }
                        if (body.mode === FileChooserMode.Save && !entry.isDir) {
                          setSaveName(entry.name);
                          return;
                        }
                        if (body.multiple) {
                          setSelectedPaths((prev) =>
                            prev.includes(entry.path)
                              ? prev.filter((p) => p !== entry.path)
                              : [...prev, entry.path]
                          );
                        } else {
                          setSelectedPaths([entry.path]);
                        }
                      }}
                      onDoubleClick={() => {
                        if (entry.isDir) {
                          setCwd(entry.path);
                          setSelectedPaths([]);
                        } else {
                          onAnswer(
                            PortalAnswer.FileChooser({
                              paths: [entry.path],
                              currentFilter:
                                body.filters.length > 0 ? filterIdx : undefined,
                              choices: new Map(Object.entries(choiceValues)),
                            })
                          );
                        }
                      }}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-ui-control px-2.5 py-1.5 text-left text-ui-body transition-colors",
                        selected
                          ? "bg-ui-accent text-white"
                          : "hover-fill:bg-black/6 dark:hover-fill:bg-white/10"
                      )}
                    >
                      {entry.isDir ? (
                        <FolderIcon className="size-4 shrink-0 text-sky-500" />
                      ) : (
                        <FileIcon className="size-4 shrink-0 opacity-75" />
                      )}
                      <span className="truncate">{entry.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2 border-t border-ui-separator px-4 py-3">
          {body.mode === FileChooserMode.SaveFiles && body.files.length > 0 && (
            <div className="rounded-ui-control bg-black/5 px-2.5 py-1.5 text-ui-small text-ui-label-secondary dark:bg-white/8">
              {_("Files to save (%d):", body.files.length)}{" "}
              <span className="font-mono text-ui-label">
                {body.files.slice(0, 4).join(", ")}
                {body.files.length > 4 ? ` +${body.files.length - 4}` : ""}
              </span>
            </div>
          )}
          {body.mode === FileChooserMode.Save && (
            <div className="flex items-center gap-2">
              <span className="text-ui-small font-medium text-ui-label-secondary">
                {_("Name")}
              </span>
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && canConfirm) {
                    e.preventDefault();
                    confirm();
                  }
                }}
                className="h-7 flex-1 rounded-ui-control border border-ui-separator bg-black/5 px-2 text-ui-body text-ui-label outline-none focus:border-ui-accent dark:bg-white/10"
              />
            </div>
          )}

          {body.choices.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {body.choices.map((c) =>
                c.options.length === 0 ? (
                  <label
                    key={c.id}
                    className="flex items-center gap-1.5 text-ui-body"
                  >
                    <input
                      type="checkbox"
                      checked={choiceValues[c.id] === "true"}
                      onChange={(e) =>
                        setChoiceValues((prev) => ({
                          ...prev,
                          [c.id]: e.target.checked ? "true" : "false",
                        }))
                      }
                    />
                    <span>{c.label}</span>
                  </label>
                ) : (
                  <div key={c.id} className="flex items-center gap-1.5 text-ui-body">
                    <span className="text-ui-label-secondary">{c.label}:</span>
                    <Select
                      value={choiceValues[c.id]}
                      items={c.options.map((o) => ({ value: o.id, label: o.label }))}
                      onValueChange={(val) =>
                        setChoiceValues((prev) => ({
                          ...prev,
                          [c.id]: String(val),
                        }))
                      }
                    >
                      <SelectTrigger size="sm" aria-label={c.label}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {c.options.map((o) => (
                          <SelectItem key={o.id} value={o.id}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            {body.filters.length > 0 ? (
              <Select
                value={filterIdx}
                items={body.filters.map((f, idx) => ({ value: idx, label: f.name }))}
                onValueChange={(val) => setFilterIdx(Number(val))}
              >
                <SelectTrigger aria-label={_("File type")} className="max-w-[200px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {body.filters.map((f, idx) => (
                    <SelectItem key={f.name} value={idx}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => onAnswer(PortalAnswer.Canceled())}
              >
                Cancel
              </Button>
              <Button disabled={!canConfirm} onClick={confirm}>
                {body.acceptLabel ||
                  (body.mode === FileChooserMode.Save ? "Save" : "Open")}
              </Button>
            </div>
          </div>
        </div>
    </ModalSheet>
  );
}
