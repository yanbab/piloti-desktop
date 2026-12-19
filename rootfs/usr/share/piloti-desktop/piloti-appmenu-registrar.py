#!/usr/bin/env python3
"""Canonical AppMenu Registrar (`com.canonical.AppMenu.Registrar`) daemon.

Keeps a single connection to the D-Bus session bus using pure Python stdlib:
- Owns `com.canonical.AppMenu.Registrar` at `/com/canonical/AppMenu/Registrar`
- Implements `RegisterWindow(u, o)`, `UnregisterWindow(u)`,
  `GetMenuForWindow(u) -> (s, o)`, and `GetMenus() -> a(uso)`
- Emits `WindowRegistered(u, s, o)` and `WindowUnregistered(u)`
- Cleans up registrations when a bus client disconnects (`NameOwnerChanged`)
"""
from __future__ import annotations

import os
import selectors
import socket
import struct
import sys

SERVICE_NAME = "com.canonical.AppMenu.Registrar"
OBJECT_PATH = "/com/canonical/AppMenu/Registrar"
INTERFACE_NAME = "com.canonical.AppMenu.Registrar"

DBUS_SERVICE = "org.freedesktop.DBus"
DBUS_PATH = "/org/freedesktop/DBus"
DBUS_INTERFACE = "org.freedesktop.DBus"
PEER_INTERFACE = "org.freedesktop.DBus.Peer"
INTROSPECTABLE_INTERFACE = "org.freedesktop.DBus.Introspectable"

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

REGISTRAR_INTROSPECT_XML = """<!DOCTYPE node PUBLIC "-//freedesktop//DTD D-BUS Object Introspection 1.0//EN"
"http://www.freedesktop.org/standards/dbus/1.0/introspect.dtd">
<node>
  <interface name="org.freedesktop.DBus.Peer">
    <method name="Ping"/>
    <method name="GetMachineId">
      <arg name="machine_uuid" type="s" direction="out"/>
    </method>
  </interface>
  <interface name="org.freedesktop.DBus.Introspectable">
    <method name="Introspect">
      <arg name="xml_data" type="s" direction="out"/>
    </method>
  </interface>
  <interface name="com.canonical.AppMenu.Registrar">
    <method name="RegisterWindow">
      <arg name="windowId" type="u" direction="in"/>
      <arg name="menuObjectPath" type="o" direction="in"/>
    </method>
    <method name="UnregisterWindow">
      <arg name="windowId" type="u" direction="in"/>
    </method>
    <method name="GetMenuForWindow">
      <arg name="windowId" type="u" direction="in"/>
      <arg name="service" type="s" direction="out"/>
      <arg name="menuObjectPath" type="o" direction="out"/>
    </method>
    <method name="GetMenus">
      <arg name="menus" type="a(uso)" direction="out"/>
    </method>
    <signal name="WindowRegistered">
      <arg name="windowId" type="u"/>
      <arg name="service" type="s"/>
      <arg name="menuObjectPath" type="o"/>
    </signal>
    <signal name="WindowUnregistered">
      <arg name="windowId" type="u"/>
    </signal>
  </interface>
</node>
"""

CHILD_INTROSPECT_XML = {
    "/": '<!DOCTYPE node PUBLIC "-//freedesktop//DTD D-BUS Object Introspection 1.0//EN"\n"http://www.freedesktop.org/standards/dbus/1.0/introspect.dtd">\n<node><node name="com"/></node>\n',
    "/com": '<!DOCTYPE node PUBLIC "-//freedesktop//DTD D-BUS Object Introspection 1.0//EN"\n"http://www.freedesktop.org/standards/dbus/1.0/introspect.dtd">\n<node><node name="canonical"/></node>\n',
    "/com/canonical": '<!DOCTYPE node PUBLIC "-//freedesktop//DTD D-BUS Object Introspection 1.0//EN"\n"http://www.freedesktop.org/standards/dbus/1.0/introspect.dtd">\n<node><node name="AppMenu"/></node>\n',
    "/com/canonical/AppMenu": '<!DOCTYPE node PUBLIC "-//freedesktop//DTD D-BUS Object Introspection 1.0//EN"\n"http://www.freedesktop.org/standards/dbus/1.0/introspect.dtd">\n<node><node name="Registrar"/></node>\n',
}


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


def encode_so_body(service: str, path: str) -> bytes:
    buf = bytearray()
    _encode_string(buf, service)
    _encode_string(buf, path)
    return bytes(buf)


def encode_u_body(window_id: int) -> bytes:
    return struct.pack("<I", window_id & 0xFFFFFFFF)


def encode_uso_body(window_id: int, service: str, path: str) -> bytes:
    buf = bytearray()
    buf.extend(struct.pack("<I", window_id & 0xFFFFFFFF))
    _encode_string(buf, service)
    _encode_string(buf, path)
    return bytes(buf)


def encode_menus_body(entries: list[tuple[int, str, str]]) -> bytes:
    """Encode D-Bus `a(uso)` with strict 8-byte struct alignment."""
    buf = bytearray()
    _pad(buf, 4)
    len_pos = len(buf)
    buf.extend(b"\x00\x00\x00\x00")
    # Struct `(uso)` has 8-byte alignment, even when the array is empty.
    _pad(buf, 8)
    start = len(buf)
    for window_id, service, path in entries:
        _pad(buf, 8)
        buf.extend(struct.pack("<I", window_id & 0xFFFFFFFF))
        _encode_string(buf, service)
        _encode_string(buf, path)
    struct.pack_into("<I", buf, len_pos, len(buf) - start)
    return bytes(buf)


def _read_string(buf: bytes | bytearray, pos: int, endian: str) -> tuple[str, int]:
    pos = _align(pos, 4)
    (length,) = struct.unpack_from(endian + "I", buf, pos)
    pos += 4
    text = bytes(buf[pos : pos + length]).decode("utf-8", errors="replace")
    return text, pos + length + 1


def _read_uint32(buf: bytes | bytearray, pos: int, endian: str) -> tuple[int, int]:
    pos = _align(pos, 4)
    (val,) = struct.unpack_from(endian + "I", buf, pos)
    return val, pos + 4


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


def _decode_three_strings(msg: dict[str, object]) -> tuple[str, str, str] | None:
    body = msg["body"]
    fields = msg["fields"]
    endian = msg["endian"]
    assert isinstance(body, bytes) and isinstance(fields, dict) and isinstance(endian, str)
    if fields.get(FIELD_SIGNATURE) != "sss":
        return None
    try:
        s1, pos = _read_string(body, 0, endian)
        s2, pos = _read_string(body, pos, endian)
        s3, _ = _read_string(body, pos, endian)
        return s1, s2, s3
    except (struct.error, IndexError):
        return None


def _read_machine_id() -> str:
    for candidate in ("/etc/machine-id", "/var/lib/dbus/machine-id"):
        try:
            with open(candidate, "r", encoding="utf-8") as fh:
                val = fh.read().strip()
                if val:
                    return val
        except OSError:
            continue
    return "0" * 32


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


def run_registrar(bus_address: str | None = None) -> int:
    sock = _connect_bus(bus_address)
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

    # 2. Watch NameOwnerChanged so disconnecting clients are cleaned up
    match_serial = alloc_serial()
    sock.sendall(
        encode_message(
            MSG_METHOD_CALL,
            match_serial,
            [
                (FIELD_PATH, "o", DBUS_PATH),
                (FIELD_INTERFACE, "s", DBUS_INTERFACE),
                (FIELD_MEMBER, "s", "AddMatch"),
                (FIELD_DESTINATION, "s", DBUS_SERVICE),
                (FIELD_SIGNATURE, "g", "s"),
            ],
            encode_string_body(
                "type='signal',sender='org.freedesktop.DBus',interface='org.freedesktop.DBus',member='NameOwnerChanged'"
            ),
        )
    )

    # 3. RequestName("com.canonical.AppMenu.Registrar")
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

    rx_buf = bytearray()
    # Ordered registrations keyed by (sender, window_id) -> menu_object_path
    registrations: dict[tuple[str, int], str] = {}
    # Latest registration per X11/synthetic window_id -> (sender, menu_object_path)
    by_window_id: dict[int, tuple[str, str]] = {}

    def refresh_window_id(window_id: int) -> None:
        latest: tuple[str, str] | None = None
        for (s, wid), path in registrations.items():
            if wid == window_id:
                latest = (s, path)
        if latest is not None:
            by_window_id[window_id] = latest
        else:
            by_window_id.pop(window_id, None)

    def emit_signal(member: str, signature: str, body: bytes) -> None:
        sock.sendall(
            encode_message(
                MSG_SIGNAL,
                alloc_serial(),
                [
                    (FIELD_PATH, "o", OBJECT_PATH),
                    (FIELD_INTERFACE, "s", INTERFACE_NAME),
                    (FIELD_MEMBER, "s", member),
                    (FIELD_SIGNATURE, "g", signature),
                ],
                body,
            )
        )

    def reply_ok(
        to_msg: dict[str, object], signature: str = "", body: bytes = b""
    ) -> None:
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
        if signature:
            reply_fields.append((FIELD_SIGNATURE, "g", signature))
        sock.sendall(encode_message(MSG_METHOD_RETURN, alloc_serial(), reply_fields, body))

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
        mtype = msg["type"]
        fields = msg["fields"]
        endian = msg["endian"]
        body = msg["body"]
        assert isinstance(fields, dict) and isinstance(endian, str) and isinstance(body, bytes)

        if mtype == MSG_ERROR and fields.get(FIELD_REPLY_SERIAL) in (
            hello_serial,
            req_name_serial,
        ):
            return False

        if mtype == MSG_SIGNAL:
            iface = fields.get(FIELD_INTERFACE)
            member = fields.get(FIELD_MEMBER)
            if iface == DBUS_INTERFACE and member == "NameLost":
                if _decode_first_string(msg) == SERVICE_NAME:
                    return False
            elif iface == DBUS_INTERFACE and member == "NameOwnerChanged":
                triple = _decode_three_strings(msg)
                if triple is not None:
                    _name, old_owner, new_owner = triple
                    if old_owner and new_owner == "":
                        removed = [
                            (s, wid)
                            for (s, wid) in registrations
                            if s == old_owner
                        ]
                        for key in removed:
                            registrations.pop(key, None)
                            refresh_window_id(key[1])
                            emit_signal("WindowUnregistered", "u", encode_u_body(key[1]))
            return True

        if mtype != MSG_METHOD_CALL:
            return True

        path = fields.get(FIELD_PATH)
        iface = fields.get(FIELD_INTERFACE)
        member = fields.get(FIELD_MEMBER)
        sender = fields.get(FIELD_SENDER)

        if iface == PEER_INTERFACE:
            if member == "Ping":
                reply_ok(msg)
                return True
            if member == "GetMachineId":
                reply_ok(msg, "s", encode_string_body(_read_machine_id()))
                return True

        if iface == INTROSPECTABLE_INTERFACE and member == "Introspect":
            if path == OBJECT_PATH:
                reply_ok(msg, "s", encode_string_body(REGISTRAR_INTROSPECT_XML))
                return True
            if isinstance(path, str) and path in CHILD_INTROSPECT_XML:
                reply_ok(msg, "s", encode_string_body(CHILD_INTROSPECT_XML[path]))
                return True
            reply_error(
                msg,
                "org.freedesktop.DBus.Error.UnknownObject",
                f"Unknown object {path}",
            )
            return True

        if path == OBJECT_PATH and iface in (None, INTERFACE_NAME):
            if member == "RegisterWindow":
                if not isinstance(sender, str) or not sender or fields.get(FIELD_SIGNATURE) != "uo":
                    reply_error(msg, "org.freedesktop.DBus.Error.InvalidArgs", "Expected (u, o)")
                    return True
                try:
                    window_id, pos = _read_uint32(body, 0, endian)
                    menu_path, _ = _read_string(body, pos, endian)
                except (struct.error, IndexError):
                    reply_error(msg, "org.freedesktop.DBus.Error.InvalidArgs", "Malformed (u, o)")
                    return True
                if not menu_path.startswith("/"):
                    reply_error(msg, "org.freedesktop.DBus.Error.InvalidArgs", "Invalid object path")
                    return True
                key = (sender, window_id)
                registrations.pop(key, None)
                registrations[key] = menu_path
                by_window_id[window_id] = (sender, menu_path)
                reply_ok(msg)
                emit_signal("WindowRegistered", "uso", encode_uso_body(window_id, sender, menu_path))
                return True

            if member == "UnregisterWindow":
                if not isinstance(sender, str) or not sender or fields.get(FIELD_SIGNATURE) != "u":
                    reply_error(msg, "org.freedesktop.DBus.Error.InvalidArgs", "Expected (u)")
                    return True
                try:
                    window_id, _ = _read_uint32(body, 0, endian)
                except (struct.error, IndexError):
                    reply_error(msg, "org.freedesktop.DBus.Error.InvalidArgs", "Malformed (u)")
                    return True
                removed = registrations.pop((sender, window_id), None)
                if removed is not None:
                    refresh_window_id(window_id)
                reply_ok(msg)
                if removed is not None:
                    emit_signal("WindowUnregistered", "u", encode_u_body(window_id))
                return True

            if member == "GetMenuForWindow":
                if fields.get(FIELD_SIGNATURE) != "u":
                    reply_error(msg, "org.freedesktop.DBus.Error.InvalidArgs", "Expected (u)")
                    return True
                try:
                    window_id, _ = _read_uint32(body, 0, endian)
                except (struct.error, IndexError):
                    reply_error(msg, "org.freedesktop.DBus.Error.InvalidArgs", "Malformed (u)")
                    return True
                service, menu_path = by_window_id.get(window_id, ("", "/"))
                reply_ok(msg, "so", encode_so_body(service, menu_path))
                return True

            if member == "GetMenus":
                entries = [
                    (wid, s, mpath)
                    for (s, wid), mpath in registrations.items()
                    if mpath != "/"
                ]
                reply_ok(msg, "a(uso)", encode_menus_body(entries))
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
    finally:
        sel.close()
        sock.close()
    return 0


def main() -> int:
    bus_addr = os.environ.get("DBUS_SESSION_BUS_ADDRESS")
    return run_registrar(bus_addr)


if __name__ == "__main__":
    raise SystemExit(main())

