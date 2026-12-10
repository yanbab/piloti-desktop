#!/usr/bin/env python3
"""Persistent D-Bus session bridge for Piloti shell <-> app module IPC.

Keeps a single connection to the D-Bus session bus for the life of the shell:
- App modules call `org.piloti.Shell.Send(jsonWords)` over Domicile's native
  `dbus.call` (zero per-call process spawns). The bridge returns an empty
  METHOD_RETURN immediately and writes each `jsonWords` string as a line on stdout.
- The shell writes JSON `ShellMessage` lines on stdin, and the bridge emits
  `org.piloti.Shell.Message(json)` signals directly on the session bus (zero
  per-signal `gdbus emit` spawns).
"""
from __future__ import annotations

import os
import selectors
import socket
import struct
import sys

SERVICE_NAME = "org.piloti.Shell"
OBJECT_PATH = "/org/piloti/Shell"
INTERFACE_NAME = "org.piloti.Shell"
SEND_MEMBER = "Send"
SIGNAL_MEMBER = "Message"

DBUS_SERVICE = "org.freedesktop.DBus"
DBUS_PATH = "/org/freedesktop/DBus"
DBUS_INTERFACE = "org.freedesktop.DBus"
PEER_INTERFACE = "org.freedesktop.DBus.Peer"

MSG_METHOD_CALL = 1
MSG_METHOD_RETURN = 2
MSG_ERROR = 3
MSG_SIGNAL = 4

FLAG_NO_REPLY_EXPECTED = 0x1

FIELD_PATH = 1
FIELD_INTERFACE = 2
FIELD_MEMBER = 3
FIELD_ERROR_NAME = 4
FIELD_REPLY_SERIAL = 5
FIELD_DESTINATION = 6
FIELD_SENDER = 7
FIELD_SIGNATURE = 8

# DBUS_NAME_FLAG_ALLOW_REPLACEMENT (0x1) | DBUS_NAME_FLAG_REPLACE_EXISTING (0x2)
REQUEST_NAME_FLAGS = 0x3


def _align(offset: int, bound: int) -> int:
    return (offset + bound - 1) & ~(bound - 1)


def _pad(buf: bytearray, bound: int) -> None:
    rem = len(buf) % bound
    if rem:
        buf.extend(b"\x00" * (bound - rem))


def _unescape_dbus_value(raw: str) -> str:
    out = []
    i = 0
    while i < len(raw):
        if raw[i] == "%" and i + 2 < len(raw):
            try:
                out.append(chr(int(raw[i + 1 : i + 3], 16)))
                i += 3
                continue
            except ValueError:
                pass
        out.append(raw[i])
        i += 1
    return "".join(out)


def parse_bus_address(address: str | None = None) -> tuple[str, str]:
    """Return (kind, value) where kind is 'path' or 'abstract'."""
    if not address:
        runtime = os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}"
        return ("path", f"{runtime}/bus")
    for entry in address.split(";"):
        entry = entry.strip()
        if not entry.startswith("unix:"):
            continue
        params: dict[str, str] = {}
        for part in entry[5:].split(","):
            if "=" in part:
                k, v = part.split("=", 1)
                params[k] = _unescape_dbus_value(v)
        if "path" in params:
            return ("path", params["path"])
        if "abstract" in params:
            return ("abstract", params["abstract"])
    raise RuntimeError(f"Unsupported DBUS_SESSION_BUS_ADDRESS: {address}")


def _encode_string(buf: bytearray, text: str) -> None:
    raw = text.encode("utf-8")
    _pad(buf, 4)
    buf.extend(struct.pack("<I", len(raw)))
    buf.extend(raw)
    buf.append(0)


def _encode_sig(buf: bytearray, sig: str) -> None:
    raw = sig.encode("utf-8")
    buf.append(len(raw))
    buf.extend(raw)
    buf.append(0)


def encode_message(
    msg_type: int,
    serial: int,
    fields: list[tuple[int, str, object]],
    body: bytes = b"",
    flags: int = 0,
) -> bytes:
    """Encode a little-endian D-Bus 1.0 message."""
    fields_buf = bytearray()
    for code, vsig, val in fields:
        _pad(fields_buf, 8)
        fields_buf.append(code)
        _encode_sig(fields_buf, vsig)
        if vsig in ("s", "o"):
            _encode_string(fields_buf, str(val))
        elif vsig == "u":
            _pad(fields_buf, 4)
            fields_buf.extend(struct.pack("<I", int(val)))
        elif vsig == "g":
            _encode_sig(fields_buf, str(val))
        else:
            raise ValueError(f"Unsupported header field signature: {vsig}")

    header = bytearray(
        struct.pack(
            "<4BIII",
            ord("l"),
            msg_type,
            flags,
            1,
            len(body),
            serial,
            len(fields_buf),
        )
    )
    header.extend(fields_buf)
    _pad(header, 8)
    header.extend(body)
    return bytes(header)


def encode_string_body(value: str) -> bytes:
    buf = bytearray()
    _encode_string(buf, value)
    return bytes(buf)


def encode_su_body(name: str, flags: int) -> bytes:
    buf = bytearray()
    _encode_string(buf, name)
    _pad(buf, 4)
    buf.extend(struct.pack("<I", flags))
    return bytes(buf)


def _read_string(buf: bytes | bytearray, pos: int, endian: str) -> tuple[str, int]:
    pos = _align(pos, 4)
    (length,) = struct.unpack_from(endian + "I", buf, pos)
    pos += 4
    text = bytes(buf[pos : pos + length]).decode("utf-8", errors="replace")
    return text, pos + length + 1


def decode_message(
    buf: bytes | bytearray,
) -> tuple[dict[str, object], int] | None:
    """Decode one complete D-Bus message from `buf`, or return None if incomplete."""
    if len(buf) < 16:
        return None
    byte_order = buf[0]
    if byte_order == ord("l"):
        endian = "<"
    elif byte_order == ord("B"):
        endian = ">"
    else:
        raise ValueError(f"Invalid D-Bus byte order: {byte_order!r}")

    msg_type, flags, _version = buf[1], buf[2], buf[3]
    body_len, serial, fields_len = struct.unpack_from(endian + "III", buf, 4)
    fields_end = 16 + fields_len
    body_start = _align(fields_end, 8)
    total_len = body_start + body_len
    if len(buf) < total_len:
        return None

    fields: dict[int, object] = {}
    pos = 16
    while pos < fields_end:
        pos = _align(pos, 8)
        if pos >= fields_end:
            break
        code = buf[pos]
        pos += 1
        sig_len = buf[pos]
        pos += 1
        vsig = bytes(buf[pos : pos + sig_len]).decode("ascii")
        pos += sig_len + 1
        if vsig in ("s", "o"):
            val, pos = _read_string(buf, pos, endian)
            fields[code] = val
        elif vsig in ("u", "i", "b"):
            pos = _align(pos, 4)
            (val,) = struct.unpack_from(endian + ("I" if vsig != "i" else "i"), buf, pos)
            pos += 4
            fields[code] = val
        elif vsig == "g":
            glen = buf[pos]
            pos += 1
            fields[code] = bytes(buf[pos : pos + glen]).decode("ascii")
            pos += glen + 1
        elif vsig == "y":
            fields[code] = buf[pos]
            pos += 1
        elif vsig in ("q", "n"):
            pos = _align(pos, 2)
            (val,) = struct.unpack_from(endian + ("H" if vsig == "q" else "h"), buf, pos)
            pos += 2
            fields[code] = val
        elif vsig in ("t", "x", "d"):
            pos = _align(pos, 8)
            fmt = {"t": "Q", "x": "q", "d": "d"}[vsig]
            (val,) = struct.unpack_from(endian + fmt, buf, pos)
            pos += 8
            fields[code] = val
        else:
            break

    body = bytes(buf[body_start:total_len])
    return (
        {
            "endian": endian,
            "type": msg_type,
            "flags": flags,
            "serial": serial,
            "fields": fields,
            "body": body,
        },
        total_len,
    )


def _decode_first_string(msg: dict[str, object]) -> str | None:
    body = msg["body"]
    fields = msg["fields"]
    endian = msg["endian"]
    assert isinstance(body, bytes) and isinstance(fields, dict) and isinstance(endian, str)
    sig = fields.get(FIELD_SIGNATURE, "")
    if not isinstance(sig, str) or not sig.startswith("s") or len(body) < 5:
        return None
    val, _ = _read_string(body, 0, endian)
    return val


def _connect_bus(address: str | None = None) -> socket.socket:
    kind, target = parse_bus_address(address)
    sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    sock.connect(f"\x00{target}" if kind == "abstract" else target)

    uid_hex = str(os.getuid()).encode("ascii").hex()
    sock.sendall(f"\x00AUTH EXTERNAL {uid_hex}\r\n".encode("ascii"))

    line = bytearray()
    while not line.endswith(b"\r\n"):
        chunk = sock.recv(1024)
        if not chunk:
            raise RuntimeError("D-Bus closed connection during auth")
        line.extend(chunk)
    resp = bytes(line).decode("ascii", errors="replace").strip()
    if not resp.startswith("OK "):
        raise RuntimeError(f"D-Bus auth rejected: {resp}")

    sock.sendall(b"BEGIN\r\n")
    return sock


def run_bridge(
    bus_address: str | None = None,
    stdin_fd: int | None = None,
    stdout_write=None,
) -> int:
    sock = _connect_bus(bus_address)
    if stdin_fd is None:
        stdin_fd = sys.stdin.fileno()
    if stdout_write is None:
        def stdout_write(text: str) -> None:
            sys.stdout.write(text)
            sys.stdout.flush()

    next_serial = 1

    def alloc_serial() -> int:
        nonlocal next_serial
        s = next_serial
        next_serial += 1
        return s

    # 1. Hello() -> registers on the bus
    hello_serial = alloc_serial()
    sock.sendall(
        encode_message(
            MSG_METHOD_CALL,
            hello_serial,
            [
                (FIELD_PATH, "o", DBUS_PATH),
                (FIELD_INTERFACE, "s", DBUS_INTERFACE),
                (FIELD_MEMBER, "s", "Hello"),
                (FIELD_DESTINATION, "s", DBUS_SERVICE),
            ],
        )
    )

    # 2. RequestName("org.piloti.Shell", ALLOW_REPLACEMENT | REPLACE_EXISTING)
    req_name_serial = alloc_serial()
    sock.sendall(
        encode_message(
            MSG_METHOD_CALL,
            req_name_serial,
            [
                (FIELD_PATH, "o", DBUS_PATH),
                (FIELD_INTERFACE, "s", DBUS_INTERFACE),
                (FIELD_MEMBER, "s", "RequestName"),
                (FIELD_DESTINATION, "s", DBUS_SERVICE),
                (FIELD_SIGNATURE, "g", "su"),
            ],
            encode_su_body(SERVICE_NAME, REQUEST_NAME_FLAGS),
        )
    )

    sock.setblocking(False)
    sel = selectors.DefaultSelector()
    sel.register(sock, selectors.EVENT_READ, data="dbus")
    sel.register(stdin_fd, selectors.EVENT_READ, data="stdin")

    rx_buf = bytearray()
    stdin_buf = bytearray()
    ready_announced = False

    def reply_ok(to_msg: dict[str, object]) -> None:
        flags = int(to_msg["flags"])  # type: ignore[arg-type]
        if flags & FLAG_NO_REPLY_EXPECTED:
            return
        fields = to_msg["fields"]
        assert isinstance(fields, dict)
        reply_fields: list[tuple[int, str, object]] = [
            (FIELD_REPLY_SERIAL, "u", int(to_msg["serial"])),  # type: ignore[arg-type]
        ]
        sender = fields.get(FIELD_SENDER)
        if isinstance(sender, str):
            reply_fields.append((FIELD_DESTINATION, "s", sender))
        sock.sendall(encode_message(MSG_METHOD_RETURN, alloc_serial(), reply_fields))

    def reply_error(to_msg: dict[str, object], error_name: str, text: str) -> None:
        flags = int(to_msg["flags"])  # type: ignore[arg-type]
        if flags & FLAG_NO_REPLY_EXPECTED:
            return
        fields = to_msg["fields"]
        assert isinstance(fields, dict)
        reply_fields: list[tuple[int, str, object]] = [
            (FIELD_ERROR_NAME, "s", error_name),
            (FIELD_REPLY_SERIAL, "u", int(to_msg["serial"])),  # type: ignore[arg-type]
            (FIELD_SIGNATURE, "g", "s"),
        ]
        sender = fields.get(FIELD_SENDER)
        if isinstance(sender, str):
            reply_fields.append((FIELD_DESTINATION, "s", sender))
        sock.sendall(
            encode_message(
                MSG_ERROR,
                alloc_serial(),
                reply_fields,
                encode_string_body(text),
            )
        )

    def handle_dbus_message(msg: dict[str, object]) -> bool:
        nonlocal ready_announced
        mtype = msg["type"]
        fields = msg["fields"]
        assert isinstance(fields, dict)

        if mtype == MSG_METHOD_RETURN and fields.get(FIELD_REPLY_SERIAL) == req_name_serial:
            if not ready_announced:
                ready_announced = True
                stdout_write('{"ready":true}\n')
            return True

        if mtype == MSG_ERROR and fields.get(FIELD_REPLY_SERIAL) in (hello_serial, req_name_serial):
            return False

        if mtype == MSG_SIGNAL:
            if (
                fields.get(FIELD_INTERFACE) == DBUS_INTERFACE
                and fields.get(FIELD_MEMBER) == "NameLost"
                and _decode_first_string(msg) == SERVICE_NAME
            ):
                return False
            return True

        if mtype == MSG_METHOD_CALL:
            path = fields.get(FIELD_PATH)
            iface = fields.get(FIELD_INTERFACE)
            member = fields.get(FIELD_MEMBER)

            if iface == PEER_INTERFACE and member == "Ping":
                reply_ok(msg)
                return True

            if (
                path == OBJECT_PATH
                and iface in (None, INTERFACE_NAME)
                and member == SEND_MEMBER
            ):
                payload = _decode_first_string(msg)
                reply_ok(msg)
                if payload is not None:
                    stdout_write(payload.replace("\r", " ").replace("\n", " ") + "\n")
                return True

            reply_error(
                msg,
                "org.freedesktop.DBus.Error.UnknownMethod",
                f"Unknown method {iface}.{member} on {path}",
            )
        return True

    try:
        running = True
        while running:
            for key, _ in sel.select():
                if key.data == "dbus":
                    try:
                        chunk = sock.recv(65536)
                    except BlockingIOError:
                        continue
                    if not chunk:
                        running = False
                        break
                    rx_buf.extend(chunk)
                    while True:
                        decoded = decode_message(rx_buf)
                        if decoded is None:
                            break
                        msg, consumed = decoded
                        del rx_buf[:consumed]
                        if not handle_dbus_message(msg):
                            running = False
                            break
                elif key.data == "stdin":
                    chunk = os.read(stdin_fd, 65536)
                    if not chunk:
                        running = False
                        break
                    stdin_buf.extend(chunk)
                    while True:
                        nl = stdin_buf.find(b"\n")
                        if nl < 0:
                            break
                        line = bytes(stdin_buf[:nl]).decode("utf-8", errors="replace").strip()
                        del stdin_buf[: nl + 1]
                        if not line:
                            continue
                        sock.sendall(
                            encode_message(
                                MSG_SIGNAL,
                                alloc_serial(),
                                [
                                    (FIELD_PATH, "o", OBJECT_PATH),
                                    (FIELD_INTERFACE, "s", INTERFACE_NAME),
                                    (FIELD_MEMBER, "s", SIGNAL_MEMBER),
                                    (FIELD_SIGNATURE, "g", "s"),
                                ],
                                encode_string_body(line),
                            )
                        )
    finally:
        sel.close()
        sock.close()
    return 0


def main() -> int:
    bus_addr = os.environ.get("DBUS_SESSION_BUS_ADDRESS")
    return run_bridge(bus_addr)


if __name__ == "__main__":
    raise SystemExit(main())
