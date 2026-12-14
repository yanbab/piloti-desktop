/** The menu of an empty spot in a folder. */
import { PointMenu, PointSubmenu } from "@/ui/components/ui/point-menu";
import { MENU_ITEM_CLASS, MENU_SEPARATOR_CLASS } from "@/ui/components/ui/menu-styles";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { type WebVfsEntry } from "@/core/files/vfs-paths";
import { templateLabel, type TemplateMenu } from "@/core/files/templates";
import { NewFileMenuLabel } from "@/ui/components/ui/file-type-icon";

export function FolderBackgroundMenu({
  at,
  templates,
  canPaste,
  onClose,
  onNewFolder,
  onNewTextFile,
  onNewFromTemplate,
  onPaste,
  onOpenTerminal,
}: {
  at: { x: number; y: number };
  templates: TemplateMenu;
  canPaste: boolean;
  onClose: () => void;
  onNewFolder: () => void;
  onNewTextFile: () => void;
  onNewFromTemplate: (template: WebVfsEntry) => void;
  onPaste: () => void;
  onOpenTerminal: () => void;
}) {
  return (
    <PointMenu x={at.x} y={at.y} onClose={() => onClose()}>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onNewFolder();
          }}
          className={cn(
            MENU_ITEM_CLASS,
            "w-full text-left hover:bg-ui-menu-highlight"
          )}
        >
          {_("New Folder")}
        </button>
        <PointSubmenu label={_("New…")}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onNewTextFile();
                }}
                className={cn(
                  MENU_ITEM_CLASS,
                  "w-full text-left hover:bg-ui-menu-highlight"
                )}
              >
                <NewFileMenuLabel fileName="Untitled.txt" label={_("New Text File")} />
              </button>
              {templates.top.length + templates.groups.length > 0 && <div className={MENU_SEPARATOR_CLASS} />}
              {templates.top.map((tmpl) => (
                <TemplateItem key={tmpl.path} tmpl={tmpl} onPick={() => { onClose(); onNewFromTemplate(tmpl); }} />
              ))}
              {templates.groups.map((group) => (
                <PointSubmenu key={group.name} label={_(group.name)}>
                  {group.templates.map((tmpl) => (
                    <TemplateItem key={tmpl.path} tmpl={tmpl} onPick={() => { onClose(); onNewFromTemplate(tmpl); }} />
                  ))}
                </PointSubmenu>
              ))}
        </PointSubmenu>
        {canPaste ? (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onPaste();
            }}
            className={cn(
              MENU_ITEM_CLASS,
              "w-full text-left hover:bg-ui-menu-highlight"
            )}
          >
            {_("Paste")}
          </button>
        ) : (
          <button
            type="button"
            role="menuitem"
            disabled
            className={cn(
              MENU_ITEM_CLASS,
              "w-full text-left disabled:pointer-events-none disabled:opacity-40"
            )}
          >
            {_("Paste")}
          </button>
        )}
        <div className={MENU_SEPARATOR_CLASS} />
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onOpenTerminal();
          }}
          className={cn(
            MENU_ITEM_CLASS,
            "w-full text-left hover:bg-ui-menu-highlight"
          )}
        >
          {_("Open in Terminal")}
        </button>
    </PointMenu>
  );
}

function TemplateItem({ tmpl, onPick }: { tmpl: WebVfsEntry; onPick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onPick}
      className={cn(MENU_ITEM_CLASS, "w-full text-left hover:bg-ui-menu-highlight")}
    >
      <NewFileMenuLabel fileName={tmpl.name} label={_(templateLabel(tmpl.name))} />
    </button>
  );
}
