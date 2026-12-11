import { describe, expect, it } from "bun:test";
import { parseFoundPrinters, parsePrinters, printerAddress, queueName } from "../../src/platform/native/printers";

describe("printers", () => {
  it("reads state, default and waiting jobs", () => {
    const printers = parsePrinters(
      "printer Office is idle.  enabled since now\nprinter Old disabled since now -\n",
      "system default destination: Office\n",
      "Office-12  me  1024  now\n",
    );
    expect(printers).toEqual([
      { name: "Office", state: "ready", isDefault: true, jobs: 1 },
      { name: "Old", state: "paused", isDefault: false, jobs: 0 },
    ]);
  });

  it("lists found printers once, without bare backends", () => {
    const device = (uri: string) => `Device: uri = ${uri}\n        info = Laser 200\n        make-and-model = Acme Laser\n`;
    const text = `Device: uri = ipp\n        info = IPP\n${device("dnssd://Laser._ipp._tcp.local/")}${device("dnssd://Laser._ipps._tcp.local/")}`;
    expect(parseFoundPrinters(text)).toEqual([
      { uri: "dnssd://Laser._ipps._tcp.local/", label: "Laser 200", model: "Acme Laser" },
    ]);
  });

  it("makes queue names and addresses", () => {
    expect(queueName("Épson (Bureau) #2")).toBe("Epson_Bureau_2");
    expect(printerAddress(" 192.168.1.20 ")).toBe("ipp://192.168.1.20/ipp/print");
    expect(printerAddress("socket://printer:9100")).toBe("socket://printer:9100");
  });
});
