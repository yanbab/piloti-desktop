import * as React from "react";
import { formatFileSize } from "@/core/files/file-size";
import type { VfsStat } from "@/core/ports/vfs";
import { _ } from "@/core/util/i18n";
import { imageFormatLabel, type ImageExifInfo } from "@/ui/apps/images/image-utils";
import {
  InfoPane,
  InfoPaneRow,
  InfoPaneRows,
  InfoPaneSection,
  type useInfoPane,
} from "@/ui/components/ui/info-pane";

/** Right-hand metadata pane for Images: format, pixel dimensions, file size, and JPEG EXIF. */
export function ImagesInfoPane({
  pane,
  filePath,
  fileName,
  dimensions,
  stat,
  exif,
  position,
  total,
}: {
  pane: ReturnType<typeof useInfoPane>;
  filePath: string;
  fileName: string;
  dimensions: { width: number; height: number } | null;
  stat: VfsStat | null;
  exif: ImageExifInfo | null;
  position: number;
  total: number;
}) {
  const camera = React.useMemo(() => {
    if (!exif) return undefined;
    const make = exif.make?.trim() ?? "";
    const model = exif.model?.trim() ?? "";
    if (!make && !model) return undefined;
    if (make && model.toLowerCase().startsWith(make.toLowerCase())) return model;
    return [make, model].filter(Boolean).join(" ");
  }, [exif]);

  const modifiedLabel = React.useMemo(() => {
    if (!stat?.modifiedMs) return undefined;
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(stat.modifiedMs);
    } catch {
      return undefined;
    }
  }, [stat?.modifiedMs]);

  return (
    <InfoPane pane={pane}>
      <InfoPaneRows>
        <InfoPaneRow label={_("File Name")} value={fileName} title={fileName} />
        <InfoPaneRow label={_("Format")} value={imageFormatLabel(filePath || fileName)} />
        {dimensions && (
          <InfoPaneRow
            label={_("Dimensions")}
            value={`${dimensions.width} × ${dimensions.height} px`}
          />
        )}
        {stat?.size !== undefined && <InfoPaneRow label={_("Size")} value={formatFileSize(stat.size)} />}
        {total > 1 && position >= 0 && (
          <InfoPaneRow label={_("Folder Index")} value={`${position + 1} / ${total}`} />
        )}
        {modifiedLabel && <InfoPaneRow label={_("Modified")} value={modifiedLabel} />}
      </InfoPaneRows>
      {exif && (
        <InfoPaneSection title={_("Camera & EXIF")}>
          <dl className="contents">
            {camera && <InfoPaneRow label={_("Camera")} value={camera} title={camera} />}
            {exif.dateTime && <InfoPaneRow label={_("Date Taken")} value={exif.dateTime} />}
            {exif.focalLength && <InfoPaneRow label={_("Focal Length")} value={exif.focalLength} />}
            {exif.aperture && <InfoPaneRow label={_("Aperture")} value={exif.aperture} />}
            {exif.exposureTime && <InfoPaneRow label={_("Exposure")} value={exif.exposureTime} />}
            {exif.iso !== undefined && <InfoPaneRow label={_("ISO")} value={String(exif.iso)} />}
          </dl>
        </InfoPaneSection>
      )}
    </InfoPane>
  );
}

