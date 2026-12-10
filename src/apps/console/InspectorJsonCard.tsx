import * as React from "react";
import { JsonTree } from "@/apps/console/JsonTree";
import { GroupedFormAccordion } from "@/ui/components/ui/grouped-form";

export function InspectorJsonCard({ title, data, themeMode }: { title: string; data: object; themeMode: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <GroupedFormAccordion
      title={title}
      open={open}
      onOpenChange={setOpen}
      className="shrink-0 overflow-hidden rounded-ui-box bg-ui-group"
    >
      <div className="p-3">
        <JsonTree data={data} themeMode={themeMode} />
      </div>
    </GroupedFormAccordion>
  );
}
