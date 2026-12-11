import * as React from "react";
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
import { Button } from "@/ui/components/ui/button";
import { Input } from "@/ui/components/ui/input";
import { usePiloti } from "@/platform/shared/piloti";
import {
  addPrinter,
  cancelPrintJobs,
  findPrinters,
  listPrinters,
  printerAddress,
  printTestPage,
  queueName,
  removePrinter,
  resumePrinter,
  setDefaultPrinter,
  type FoundPrinter,
  type Printer,
  type PrinterResult,
} from "@/platform/shared/system-commands";
import { _ } from "@/core/util/i18n";

/** How often the printers' state is read while the pane shows. */
const REFRESH_MS = 4000;

export function PrintersPane() {
  const piloti = usePiloti();
  const [printers, setPrinters] = React.useState<Printer[] | null>();
  const [found, setFound] = React.useState<FoundPrinter[]>();
  const [address, setAddress] = React.useState("");
  const [busy, setBusy] = React.useState<string>();
  const [error, setError] = React.useState("");

  const reload = React.useCallback(() => listPrinters(piloti).then(setPrinters), [piloti]);
  const search = React.useCallback(() => {
    setFound(undefined);
    void findPrinters(piloti).then(setFound);
  }, [piloti]);
  React.useEffect(() => {
    void reload();
    search();
    const timer = window.setInterval(() => void reload(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [reload, search]);

  const run = async (id: string, action: () => Promise<PrinterResult>) => {
    setBusy(id);
    setError("");
    const done = await action();
    if (!done.ok) setError(done.error);
    await reload();
    setBusy(undefined);
    return done.ok;
  };
  const add = (printer: FoundPrinter) => run(printer.uri, () => addPrinter(piloti, printer));

  if (printers === undefined) return null;
  const note = (text: string) => (
    <GroupedFormRow>
      <GroupedFormRowDescription>{text}</GroupedFormRowDescription>
    </GroupedFormRow>
  );
  if (printers === null)
    return (
      <GroupedForm>
        <GroupedFormSection>
          <GroupedFormGroup>{note(_("Printing is not installed."))}</GroupedFormGroup>
        </GroupedFormSection>
      </GroupedForm>
    );

  const status = (printer: Printer) =>
    [
      printer.state === "paused" ? _("Paused") : printer.state === "printing" ? _("Printing") : _("Ready"),
      printer.jobs > 0 && _("%d waiting", printer.jobs),
      printer.isDefault && _("Default"),
    ]
      .filter(Boolean)
      .join(" · ");
  const action = (printer: Printer, label: string, call: (host: typeof piloti, name: string) => Promise<PrinterResult>) => (
    <Button
      variant="outline"
      size="sm"
      disabled={busy === printer.name}
      onClick={() => void run(printer.name, () => call(piloti, printer.name))}
    >
      {label}
    </Button>
  );
  const added = new Set(printers.map((printer) => printer.name));
  const nearby = found?.filter((printer) => !added.has(queueName(printer.label)));

  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Your printers")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {printers.length === 0 && note(_("No printer yet."))}
          {printers.map((printer) => (
            <GroupedFormRow key={printer.name}>
              <GroupedFormRowLabel>
                <GroupedFormRowTitle>{printer.name.replace(/_/g, " ")}</GroupedFormRowTitle>
                <GroupedFormRowDescription>{status(printer)}</GroupedFormRowDescription>
              </GroupedFormRowLabel>
              <GroupedFormRowControl>
                {printer.state === "paused" && action(printer, _("Resume"), resumePrinter)}
                {printer.jobs > 0 && action(printer, _("Cancel jobs"), cancelPrintJobs)}
                {!printer.isDefault && action(printer, _("Use by default"), setDefaultPrinter)}
                {action(printer, _("Test page"), printTestPage)}
                {action(printer, _("Remove"), removePrinter)}
              </GroupedFormRowControl>
            </GroupedFormRow>
          ))}
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Add a printer")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {nearby?.map((printer) => (
            <GroupedFormRow key={printer.uri}>
              <GroupedFormRowLabel>
                <GroupedFormRowTitle>{printer.label}</GroupedFormRowTitle>
              </GroupedFormRowLabel>
              <GroupedFormRowControl>
                <Button size="sm" disabled={busy === printer.uri} onClick={() => void add(printer)}>
                  {busy === printer.uri ? _("Adding…") : _("Add")}
                </Button>
              </GroupedFormRowControl>
            </GroupedFormRow>
          ))}
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowDescription>
                {!nearby ? _("Looking for printers…") : nearby.length ? "" : _("No new printer found. Check that it is on.")}
              </GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Button variant="outline" size="sm" disabled={!nearby} onClick={search}>
                {_("Search again")}
              </Button>
            </GroupedFormRowControl>
          </GroupedFormRow>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowDescription>{_("Or by its IP address")}</GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Input
                aria-label={_("Or by its IP address")}
                placeholder="192.168.1.20"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={!address.trim() || busy === "address"}
                onClick={() =>
                  void run("address", () =>
                    addPrinter(piloti, { uri: printerAddress(address), label: address.trim(), model: "" }),
                  ).then((ok) => ok && setAddress(""))
                }
              >
                {_("Add")}
              </Button>
            </GroupedFormRowControl>
          </GroupedFormRow>
          {error && note(error)}
        </GroupedFormGroup>
      </GroupedFormSection>
    </GroupedForm>
  );
}
