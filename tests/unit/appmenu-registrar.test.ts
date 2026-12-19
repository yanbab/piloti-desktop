import { describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const REGISTRAR_PATH = path.resolve(
  import.meta.dir,
  "../../rootfs/usr/share/piloti-desktop/piloti-appmenu-registrar.py",
);

const align = (n: number, b: number) => (n + b - 1) & ~(b - 1);

function pushString(buf: number[], text: string) {
  const raw = Buffer.from(text, "utf8");
  while (buf.length % 4) buf.push(0);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(raw.length, 0);
  buf.push(...len, ...raw, 0);
}

function pushSig(buf: number[], sig: string) {
  const raw = Buffer.from(sig, "utf8");
  buf.push(raw.length, ...raw, 0);
}

function encodeDbusMessage(
  type: number,
  serial: number,
  fields: Array<[number, "s" | "o" | "u" | "g", string | number]>,
  body: Buffer = Buffer.alloc(0),
): Buffer {
  const f: number[] = [];
  for (const [code, sig, val] of fields) {
    while (f.length % 8) f.push(0);
    f.push(code);
    pushSig(f, sig);
    if (sig === "s" || sig === "o") pushString(f, String(val));
    else if (sig === "u") {
      while (f.length % 4) f.push(0);
      const u = Buffer.alloc(4);
      u.writeUInt32LE(Number(val), 0);
      f.push(...u);
    } else pushSig(f, String(val));
  }
  const hdr = Buffer.alloc(16);
  hdr.writeUInt8("l".charCodeAt(0), 0);
  hdr.writeUInt8(type, 1);
  hdr.writeUInt8(0, 2);
  hdr.writeUInt8(1, 3);
  hdr.writeUInt32LE(body.length, 4);
  hdr.writeUInt32LE(serial, 8);
  hdr.writeUInt32LE(f.length, 12);
  const padLen = align(16 + f.length, 8) - (16 + f.length);
  return Buffer.concat([hdr, Buffer.from(f), Buffer.alloc(padLen), body]);
}

function encodeStringBody(text: string): Buffer {
  const b: number[] = [];
  pushString(b, text);
  return Buffer.from(b);
}

function encodeThreeStringsBody(a: string, b: string, c: string): Buffer {
  const buf: number[] = [];
  pushString(buf, a);
  pushString(buf, b);
  pushString(buf, c);
  return Buffer.from(buf);
}

function encodeUint32Body(value: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(value, 0);
  return b;
}

function encodeRegisterWindowBody(windowId: number, menuPath: string): Buffer {
  const b: number[] = [];
  const u = Buffer.alloc(4);
  u.writeUInt32LE(windowId, 0);
  b.push(...u);
  pushString(b, menuPath);
  return Buffer.from(b);
}

interface DecodedMsg {
  type: number;
  serial: number;
  fields: Record<number, string | number>;
  body: Buffer;
}

function tryDecodeDbusMessage(buf: Buffer): { msg: DecodedMsg; consumed: number } | null {
  if (buf.length < 16) return null;
  const type = buf.readUInt8(1);
  const bodyLen = buf.readUInt32LE(4);
  const serial = buf.readUInt32LE(8);
  const fieldsLen = buf.readUInt32LE(12);
  const fieldsEnd = 16 + fieldsLen;
  const bodyStart = align(fieldsEnd, 8);
  const total = bodyStart + bodyLen;
  if (buf.length < total) return null;

  const fields: Record<number, string | number> = {};
  let pos = 16;
  while (pos < fieldsEnd) {
    pos = align(pos, 8);
    if (pos >= fieldsEnd) break;
    const code = buf.readUInt8(pos++);
    const sigLen = buf.readUInt8(pos++);
    const vsig = buf.toString("ascii", pos, pos + sigLen);
    pos += sigLen + 1;
    if (vsig === "s" || vsig === "o") {
      pos = align(pos, 4);
      const len = buf.readUInt32LE(pos);
      pos += 4;
      fields[code] = buf.toString("utf8", pos, pos + len);
      pos += len + 1;
    } else if (vsig === "u") {
      pos = align(pos, 4);
      fields[code] = buf.readUInt32LE(pos);
      pos += 4;
    } else if (vsig === "g") {
      const len = buf.readUInt8(pos++);
      fields[code] = buf.toString("ascii", pos, pos + len);
      pos += len + 1;
    } else {
      break;
    }
  }
  return { msg: { type, serial, fields, body: buf.subarray(bodyStart, total) }, consumed: total };
}

function readStringAt(buf: Buffer, pos: number): { value: string; next: number } {
  const p = align(pos, 4);
  const len = buf.readUInt32LE(p);
  const value = buf.toString("utf8", p + 4, p + 4 + len);
  return { value, next: p + 4 + len + 1 };
}

function decodeMenusArray(body: Buffer): Array<{ windowId: number; service: string; path: string }> {
  const byteLen = body.readUInt32LE(0);
  const start = align(4, 8);
  const end = start + byteLen;
  const out: Array<{ windowId: number; service: string; path: string }> = [];
  let pos = start;
  while (pos < end) {
    pos = align(pos, 8);
    if (pos >= end) break;
    const windowId = body.readUInt32LE(pos);
    pos += 4;
    const s = readStringAt(body, pos);
    const o = readStringAt(body, s.next);
    pos = o.next;
    out.push({ windowId, service: s.value, path: o.value });
  }
  return out;
}

describe("piloti-appmenu-registrar.py", () => {
  test("registers, lists, unregisters, introspects, and cleans up disconnected clients", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-appmenu-reg-"));
    const sockPath = path.join(tmpDir, "bus");

    const fromRegistrar: DecodedMsg[] = [];
    let clientSock: net.Socket | null = null;
    let srvSerial = 100;
    let requestNameReceived = false;

    const server = net.createServer((socket) => {
      clientSock = socket;
      let authed = false;
      let rx = Buffer.alloc(0);

      socket.on("data", (chunk: Buffer) => {
        rx = Buffer.concat([rx, chunk]);
        if (!authed) {
          const text = rx.toString("utf8");
          if (text.includes("AUTH EXTERNAL") && !text.includes("BEGIN\r\n")) {
            socket.write("OK 0123456789abcdef0123456789abcdef\r\n");
            rx = Buffer.alloc(0);
            return;
          }
          const beginIdx = rx.indexOf("BEGIN\r\n");
          if (beginIdx >= 0) {
            if (text.includes("AUTH EXTERNAL") && beginIdx > 0) {
              socket.write("OK 0123456789abcdef0123456789abcdef\r\n");
            }
            authed = true;
            rx = rx.subarray(beginIdx + "BEGIN\r\n".length);
          } else {
            return;
          }
        }

        while (true) {
          const res = tryDecodeDbusMessage(rx);
          if (!res) break;
          rx = rx.subarray(res.consumed);
          const { msg } = res;
          fromRegistrar.push(msg);

          if (msg.type === 1 && msg.fields[3] === "Hello") {
            socket.write(
              encodeDbusMessage(
                2,
                srvSerial++,
                [
                  [5, "u", msg.serial],
                  [8, "g", "s"],
                ],
                encodeStringBody(":1.10"),
              ),
            );
          } else if (msg.type === 1 && msg.fields[3] === "AddMatch") {
            socket.write(encodeDbusMessage(2, srvSerial++, [[5, "u", msg.serial]]));
          } else if (msg.type === 1 && msg.fields[3] === "RequestName") {
            requestNameReceived = true;
            socket.write(
              encodeDbusMessage(
                2,
                srvSerial++,
                [
                  [5, "u", msg.serial],
                  [8, "g", "u"],
                ],
                encodeUint32Body(1),
              ),
            );
          }
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(sockPath, resolve));

    const child = spawn("python3", ["-u", REGISTRAR_PATH], {
      env: { ...process.env, DBUS_SESSION_BUS_ADDRESS: `unix:path=${sockPath}` },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const waitFor = async (pred: () => boolean, timeoutMs = 4000) => {
      const start = Date.now();
      while (!pred()) {
        if (Date.now() - start > timeoutMs) throw new Error("Timed out waiting for registrar");
        await new Promise((r) => setTimeout(r, 15));
      }
    };

    try {
      await waitFor(() => requestNameReceived && clientSock !== null);

      const call = async (
        serial: number,
        pathName: string,
        iface: string,
        member: string,
        sender: string,
        sig?: string,
        body?: Buffer,
      ): Promise<DecodedMsg> => {
        const fields: Array<[number, "s" | "o" | "u" | "g", string | number]> = [
          [1, "o", pathName],
          [2, "s", iface],
          [3, "s", member],
          [7, "s", sender],
        ];
        if (sig) fields.push([8, "g", sig]);
        clientSock!.write(encodeDbusMessage(1, serial, fields, body));
        await waitFor(() => fromRegistrar.some((m) => m.type === 2 && m.fields[5] === serial));
        return fromRegistrar.find((m) => m.type === 2 && m.fields[5] === serial)!;
      };

      // 1. Empty GetMenus() -> valid 8-byte-padded empty a(uso)
      const emptyMenus = await call(201, "/com/canonical/AppMenu/Registrar", "com.canonical.AppMenu.Registrar", "GetMenus", ":1.99");
      expect(emptyMenus.fields[8]).toBe("a(uso)");
      expect(emptyMenus.body.length).toBe(8);
      expect(decodeMenusArray(emptyMenus.body)).toEqual([]);

      // 2. Introspect()
      const intro = await call(202, "/com/canonical/AppMenu/Registrar", "org.freedesktop.DBus.Introspectable", "Introspect", ":1.99");
      expect(readStringAt(intro.body, 0).value).toContain('interface name="com.canonical.AppMenu.Registrar"');

      // 3. RegisterWindow from X11 (:1.50) and two Wayland apps (:1.60, :1.70) sharing windowId=1
      await call(203, "/com/canonical/AppMenu/Registrar", "com.canonical.AppMenu.Registrar", "RegisterWindow", ":1.50", "uo", encodeRegisterWindowBody(0x2400003, "/MenuBar/1"));
      await call(204, "/com/canonical/AppMenu/Registrar", "com.canonical.AppMenu.Registrar", "RegisterWindow", ":1.60", "uo", encodeRegisterWindowBody(1, "/MenuBar/1"));
      await call(205, "/com/canonical/AppMenu/Registrar", "com.canonical.AppMenu.Registrar", "RegisterWindow", ":1.70", "uo", encodeRegisterWindowBody(1, "/MenuBar/2"));

      const regSignals = fromRegistrar.filter((m) => m.type === 4 && m.fields[3] === "WindowRegistered");
      expect(regSignals).toHaveLength(3);

      const getForX11 = await call(206, "/com/canonical/AppMenu/Registrar", "com.canonical.AppMenu.Registrar", "GetMenuForWindow", ":1.99", "u", encodeUint32Body(0x2400003));
      const svc = readStringAt(getForX11.body, 0);
      const mpath = readStringAt(getForX11.body, svc.next);
      expect([svc.value, mpath.value]).toEqual([":1.50", "/MenuBar/1"]);

      const allMenus = await call(207, "/com/canonical/AppMenu/Registrar", "com.canonical.AppMenu.Registrar", "GetMenus", ":1.99");
      expect(decodeMenusArray(allMenus.body)).toEqual([
        { windowId: 0x2400003, service: ":1.50", path: "/MenuBar/1" },
        { windowId: 1, service: ":1.60", path: "/MenuBar/1" },
        { windowId: 1, service: ":1.70", path: "/MenuBar/2" },
      ]);

      // 4. UnregisterWindow removes :1.50's window and emits WindowUnregistered
      await call(208, "/com/canonical/AppMenu/Registrar", "com.canonical.AppMenu.Registrar", "UnregisterWindow", ":1.50", "u", encodeUint32Body(0x2400003));
      await waitFor(() => fromRegistrar.filter((m) => m.type === 4 && m.fields[3] === "WindowUnregistered").length === 1);

      // 5. NameOwnerChanged cleans up :1.60 on disconnect
      clientSock!.write(
        encodeDbusMessage(
          4,
          srvSerial++,
          [
            [1, "o", "/org/freedesktop/DBus"],
            [2, "s", "org.freedesktop.DBus"],
            [3, "s", "NameOwnerChanged"],
            [7, "s", "org.freedesktop.DBus"],
            [8, "g", "sss"],
          ],
          encodeThreeStringsBody(":1.60", ":1.60", ""),
        ),
      );
      await waitFor(() => fromRegistrar.filter((m) => m.type === 4 && m.fields[3] === "WindowUnregistered").length === 2);

      const afterCleanup = await call(209, "/com/canonical/AppMenu/Registrar", "com.canonical.AppMenu.Registrar", "GetMenus", ":1.99");
      expect(decodeMenusArray(afterCleanup.body)).toEqual([
        { windowId: 1, service: ":1.70", path: "/MenuBar/2" },
      ]);
    } finally {
      child.kill();
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 15_000);
});

