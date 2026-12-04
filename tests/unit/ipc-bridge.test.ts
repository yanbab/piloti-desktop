import { describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const BRIDGE_PATH = path.resolve(
  import.meta.dir,
  "../../data/files/usr/share/piloti-desktop/piloti-ipc-bridge.py",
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

function encodeUint32Body(value: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(value, 0);
  return b;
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

function readFirstBodyString(body: Buffer): string {
  const len = body.readUInt32LE(0);
  return body.toString("utf8", 4, 4 + len);
}

describe("piloti-ipc-bridge.py", () => {
  test("relays D-Bus Send calls to stdout and stdin messages to D-Bus signals", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-ipc-"));
    const sockPath = path.join(tmpDir, "bus");

    const receivedFromBridge: DecodedMsg[] = [];
    let clientSock: net.Socket | null = null;
    let srvSerial = 100;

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
          receivedFromBridge.push(msg);

          if (msg.type === 1 && msg.fields[3] === "Hello") {
            socket.write(
              encodeDbusMessage(
                2,
                srvSerial++,
                [
                  [5, "u", msg.serial],
                  [8, "g", "s"],
                ],
                encodeStringBody(":1.42"),
              ),
            );
          } else if (msg.type === 1 && msg.fields[3] === "RequestName") {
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

    try {
      await new Promise<void>((resolve) => server.listen(sockPath, resolve));

      const bridge = spawn("python3", ["-u", BRIDGE_PATH], {
        env: { ...process.env, DBUS_SESSION_BUS_ADDRESS: `unix:path=${sockPath}` },
        stdio: ["pipe", "pipe", "pipe"],
      });

      const stdoutLines: string[] = [];
      let stderrText = "";
      let stdoutCarry = "";
      bridge.stderr.on("data", (chunk: Buffer) => {
        stderrText += chunk.toString("utf8");
      });
      bridge.stdout.on("data", (chunk: Buffer) => {
        stdoutCarry += chunk.toString("utf8");
        const parts = stdoutCarry.split("\n");
        stdoutCarry = parts.pop() ?? "";
        for (const p of parts) {
          if (p.trim()) stdoutLines.push(p.trim());
        }
      });

      const waitFor = async (cond: () => boolean, label: string) => {
        const deadline = Date.now() + 4000;
        while (!cond()) {
          if (Date.now() > deadline) {
            throw new Error(
              `Timeout waiting for ${label}${stderrText ? ` (stderr: ${stderrText.trim()})` : ""}`,
            );
          }
          await new Promise((r) => setTimeout(r, 15));
        }
      };

      await waitFor(() => stdoutLines.includes('{"ready":true}'), "bridge ready");

      // 1. Simulate module -> shell: D-Bus METHOD_CALL org.piloti.Shell.Send(jsonWords)
      const words = ["piloti-ipc", "m-1", encodeURIComponent(JSON.stringify({ ready: true }))];
      clientSock!.write(
        encodeDbusMessage(
          1,
          77,
          [
            [1, "o", "/org/piloti/Shell"],
            [2, "s", "org.piloti.Shell"],
            [3, "s", "Send"],
            [6, "s", "org.piloti.Shell"],
            [7, "s", ":1.99"],
            [8, "g", "s"],
          ],
          encodeStringBody(JSON.stringify(words)),
        ),
      );

      await waitFor(
        () =>
          stdoutLines.includes(JSON.stringify(words)) &&
          receivedFromBridge.some((m) => m.type === 2 && m.fields[5] === 77),
        "METHOD_CALL forwarded and METHOD_RETURN sent",
      );

      // 2. Simulate shell -> module: write ShellMessage JSON line to bridge stdin
      const shellMsg = JSON.stringify({ to: "m-1", type: "sync" });
      bridge.stdin.write(`${shellMsg}\n`);

      await waitFor(
        () => receivedFromBridge.some((m) => m.type === 4 && m.fields[3] === "Message"),
        "Message signal emitted on bus",
      );

      const sigMsg = receivedFromBridge.find((m) => m.type === 4 && m.fields[3] === "Message")!;
      expect(sigMsg.fields[1]).toBe("/org/piloti/Shell");
      expect(sigMsg.fields[2]).toBe("org.piloti.Shell");
      expect(readFirstBodyString(sigMsg.body)).toBe(shellMsg);

      // 3. Closing stdin makes the bridge exit cleanly
      const exited = new Promise<number | null>((resolve) =>
        bridge.once("exit", (code) => resolve(code)),
      );
      bridge.stdin.end();
      expect(await exited).toBe(0);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

