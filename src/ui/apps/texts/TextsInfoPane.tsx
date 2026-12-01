import * as React from "react";
import { FolderOpenIcon } from "lucide-react";
import { _ } from "@/core/util/i18n";
import { detectLineBreak, documentTypeName, textStats } from "@/core/text/text-info";
import {
  InfoPane,
  InfoPaneRow,
  InfoPaneRows,
  InfoPaneSection,
  InfoPaneSelectRow,
  InfoPaneStepperRow,
  InfoPaneSwitchRow,
  type useInfoPane,
} from "@/ui/components/ui/info-pane";
import { Button } from "@/ui/components/ui/button";

export interface IndentPrefs {
  autoIndent: boolean;
  /** Indent with spaces or with a tab character. */
  indentChar: "space" | "tab";
  tabWidth: number;
  indentWidth: number;
}

const LINE_BREAK_LABEL = {
  lf: "Unix/Linux (LF)",
  crlf: "Windows (CRLF)",
  cr: "Classic Mac (CR)",
  mixed: "Mixed",
} as const;

/**
 * The info pane of a text document: what the file is, how it is indented
 * (these change the editor) and its statistics.
 */
export function TextsInfoPane({
  pane,
  filePath,
  content,
  indent,
  onIndentChange,
  onOpenFolder,
}: {
  pane: ReturnType<typeof useInfoPane>;
  filePath: string | null;
  content: string;
  indent: IndentPrefs;
  onIndentChange: (patch: Partial<IndentPrefs>) => void;
  onOpenFolder: (folder: string) => void;
}) {
  const stats = React.useMemo(() => textStats(content), [content]);
  const lineBreak = React.useMemo(() => detectLineBreak(content), [content]);
  const name = filePath ? filePath.slice(filePath.lastIndexOf("/") + 1) : _("Untitled");
  const folder = filePath ? filePath.slice(0, filePath.lastIndexOf("/")) || "/" : null;

  return (
    <InfoPane pane={pane}>
      <InfoPaneRows>
        <InfoPaneRow label={_("File Name")} value={name} title={name} />
        {folder && (
          <InfoPaneRow
            label={_("Location")}
            title={folder}
            value={
              <Button
                variant="ghost"
                size="sm"
                aria-label={_("Open Containing Folder")}
                title={folder}
                onClick={() => onOpenFolder(folder)}
              >
                <FolderOpenIcon className="size-3.5" />
                {folder}
              </Button>
            }
          />
        )}
        <InfoPaneRow label={_("Document Type")} value={_(documentTypeName(filePath))} />
        <InfoPaneRow label={_("Encoding")} value="Unicode (UTF-8)" />
        <InfoPaneRow label={_("Line Break")} value={_(LINE_BREAK_LABEL[lineBreak])} />
      </InfoPaneRows>
      <InfoPaneSection title={_("Indentation")}>
        <InfoPaneSwitchRow
          label={_("Auto Indent")}
          checked={indent.autoIndent}
          onChange={(autoIndent) => onIndentChange({ autoIndent })}
        />
        <InfoPaneSelectRow
          label={_("Indent With")}
          value={indent.indentChar}
          options={[
            { value: "space", label: _("Spaces") },
            { value: "tab", label: _("Tab") },
          ]}
          onChange={(indentChar) => onIndentChange({ indentChar })}
        />
        <InfoPaneStepperRow
          label={_("Spaces per Tab")}
          value={indent.tabWidth}
          min={1}
          max={8}
          onChange={(tabWidth) => onIndentChange({ tabWidth })}
        />
        <InfoPaneStepperRow
          label={_("Spaces per Indent")}
          value={indent.indentWidth}
          min={1}
          max={8}
          onChange={(indentWidth) => onIndentChange({ indentWidth })}
        />
      </InfoPaneSection>
      <InfoPaneSection title={_("Statistics")}>
        <dl className="contents">
          <InfoPaneRow label={_("Lines")} value={stats.lines} />
          <InfoPaneRow label={_("Words")} value={stats.words} />
          <InfoPaneRow label={_("Characters")} value={stats.characters} />
        </dl>
      </InfoPaneSection>
    </InfoPane>
  );
}
