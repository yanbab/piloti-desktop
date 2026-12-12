#!/usr/bin/env python3
"""The files on the session's clipboard, for Folders and the desktop.

A web page can only put text and images on the clipboard. This speaks to the
compositor itself (`ext-data-control-v1`), with the formats file managers share:

  get    prints `{"mode": "copy" | "cut", "paths": [...]}`, or `null`.
  set    reads the same from stdin, then stays in the background and answers
         the apps that paste, until something else is copied.
  clear  empties the clipboard (cut files that were pasted).
"""
from __future__ import annotations

import json
import os
import signal
import socket
import struct
import sys
import threading
from urllib.parse import quote, unquote, urlsplit

GNOME = "x-special/gnome-copied-files"
URIS = "text/uri-list"
KDE_CUT = "application/x-kde-cutselection"
TEXT = ("text/plain;charset=utf-8", "text/plain", "UTF8_STRING")

# Fixed ids: this client creates few objects, one of each.
DISPLAY, REGISTRY, SYNC, MANAGER, SEAT, DEVICE, SOURCE = 1, 2, 3, 4, 5, 6, 7
MANAGERS = ("ext_data_control_manager_v1", "zwlr_data_control_manager_v1")


def to_uri(path: str) -> str:
    return "file://" + quote(path)


def to_paths(uris: list[str]) -> list[str]:
    paths = []
    for uri in uris:
        parts = urlsplit(uri.strip())
        if parts.scheme == "file" and parts.path.startswith("/"):
            paths.append(unquote(parts.path))
    return paths


def encode(mode: str, paths: list[str]) -> dict[str, bytes]:
    uris = [to_uri(path) for path in paths]
    formats = {
        GNOME: "\n".join([mode, *uris]),
        URIS: "".join(uri + "\r\n" for uri in uris),
        KDE_CUT: "1" if mode == "cut" else "0",
        **{name: "\n".join(paths) for name in TEXT},
    }
    return {name: text.encode("utf-8", "surrogateescape") for name, text in formats.items()}


def decode(read, offered: set[str]) -> dict | None:
    """The files on offer; `read` returns the bytes of a format."""
    if GNOME in offered:
        mode, *uris = read(GNOME).decode("utf-8", "replace").split("\n")
    elif URIS in offered:
        mode = "cut" if KDE_CUT in offered and read(KDE_CUT)[:1] == b"1" else "copy"
        uris = [line for line in read(URIS).decode("utf-8", "replace").splitlines() if line[:1] != "#"]
    else:
        return None
    paths = to_paths(uris)
    return {"mode": "cut" if mode.strip() == "cut" else "copy", "paths": paths} if paths else None


def pack_string(text: str) -> bytes:
    data = text.encode() + b"\0"
    return struct.pack("=I", len(data)) + data + b"\0" * (-len(data) % 4)


def unpack_string(body: bytes, at: int = 0) -> tuple[str, int]:
    (size,) = struct.unpack_from("=I", body, at)
    return body[at + 4 : at + 3 + size].decode(), at + 4 + size + (-size % 4)


def display_socket() -> str:
    runtime = os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}"
    name = os.environ.get("WAYLAND_DISPLAY")
    if not name:
        found = sorted(n for n in os.listdir(runtime) if n.startswith("wayland-") and n[8:].isdigit())
        name = found[0] if found else "wayland-0"
    return os.path.join(runtime, name)


class Clipboard:
    def __init__(self) -> None:
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.settimeout(3)
        self.sock.connect(display_socket())
        self.data = b""
        self.fds: list[int] = []
        self.globals: dict[str, int] = {}
        self.offers: dict[int, set[str]] = {}
        self.selection = 0
        self.synced = False
        self.formats: dict[str, bytes] = {}
        self.cancelled = False

        self.send(DISPLAY, 1, struct.pack("=I", REGISTRY))
        self.sync()
        manager = next((name for name in MANAGERS if name in self.globals), None)
        if not manager or "wl_seat" not in self.globals:
            raise RuntimeError("the compositor has no data control")
        self.bind(manager, MANAGER)
        self.bind("wl_seat", SEAT)
        self.send(MANAGER, 1, struct.pack("=II", DEVICE, SEAT))

    def send(self, target: int, opcode: int, body: bytes = b"", fd: int | None = None) -> None:
        message = struct.pack("=II", target, ((8 + len(body)) << 16) | opcode) + body
        if fd is None:
            self.sock.sendall(message)
        else:
            socket.send_fds(self.sock, [message], [fd])

    def bind(self, name: str, new_id: int) -> None:
        body = struct.pack("=I", self.globals[name]) + pack_string(name) + struct.pack("=II", 1, new_id)
        self.send(REGISTRY, 0, body)

    def sync(self) -> None:
        """Waits for the answers to everything asked so far."""
        self.synced = False
        self.send(DISPLAY, 0, struct.pack("=I", SYNC))
        while not self.synced:
            self.dispatch()

    def dispatch(self) -> None:
        data, fds, _flags, _address = socket.recv_fds(self.sock, 65536, 16)
        if not data:
            raise ConnectionError("the compositor is gone")
        self.data += data
        self.fds += fds
        while len(self.data) >= 8:
            target, word = struct.unpack_from("=II", self.data)
            size = word >> 16
            if len(self.data) < size:
                break
            body, self.data = self.data[8:size], self.data[size:]
            self.event(target, word & 0xFFFF, body)

    def event(self, target: int, opcode: int, body: bytes) -> None:
        if target == DISPLAY and opcode == 0:
            raise RuntimeError(unpack_string(body, 8)[0])
        if target == SYNC:
            self.synced = True
        elif target == REGISTRY and opcode == 0:
            (name,) = struct.unpack_from("=I", body)
            self.globals.setdefault(unpack_string(body, 4)[0], name)
        elif target == DEVICE and opcode == 0:
            self.offers[struct.unpack("=I", body)[0]] = set()
        elif target == DEVICE and opcode == 1:
            (self.selection,) = struct.unpack("=I", body)
        elif target in self.offers and opcode == 0:
            self.offers[target].add(unpack_string(body)[0])
        elif target == SOURCE and opcode == 0:
            answer = self.formats.get(unpack_string(body)[0], b"")
            threading.Thread(target=write_all, args=(self.fds.pop(0), answer), daemon=True).start()
        elif target == SOURCE and opcode == 1:
            self.cancelled = True

    def read(self, name: str) -> bytes:
        ours, theirs = os.pipe()
        self.send(self.selection, 0, pack_string(name), theirs)
        os.close(theirs)
        with os.fdopen(ours, "rb") as pipe:
            return pipe.read()

    def get(self) -> dict | None:
        self.sync()
        return decode(self.read, self.offers.get(self.selection, set()))

    def clear(self) -> None:
        self.send(DEVICE, 0, struct.pack("=I", 0))
        self.sync()

    def set(self, mode: str, paths: list[str]) -> None:
        self.formats = encode(mode, paths)
        self.send(MANAGER, 0, struct.pack("=I", SOURCE))
        for name in self.formats:
            self.send(SOURCE, 0, pack_string(name))
        self.send(DEVICE, 0, struct.pack("=I", SOURCE))
        self.sync()

    def serve(self) -> None:
        self.sock.settimeout(None)
        while not self.cancelled:
            self.dispatch()


def write_all(fd: int, data: bytes) -> None:
    try:
        with os.fdopen(fd, "wb") as pipe:
            pipe.write(data)
    except OSError:
        pass  # The app that pasted closed its end.


def serve_in_background(wanted: dict) -> int:
    """Lives on when the window that copied closes; the caller goes on once the files are there."""
    ready, tell = os.pipe()
    if os.fork():
        os.close(tell)
        return 0 if os.read(ready, 1) else 1
    os.setsid()
    clipboard = Clipboard()
    clipboard.set(wanted["mode"], wanted["paths"])
    os.write(tell, b"1")
    os.close(tell)
    null = os.open(os.devnull, os.O_RDWR)
    for fd in (0, 1, 2):
        os.dup2(null, fd)
    try:
        clipboard.serve()
    except OSError:
        pass  # The session ended.
    os._exit(0)


def main(argv: list[str]) -> int:
    command = argv[1] if len(argv) == 2 else ""
    if command == "get":
        signal.alarm(5)  # An app that never ends its answer.
        print(json.dumps(Clipboard().get()))
    elif command == "clear":
        Clipboard().clear()
    elif command == "set":
        return serve_in_background(json.load(sys.stdin))
    else:
        print("usage: piloti-file-clipboard.py get|set|clear", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
