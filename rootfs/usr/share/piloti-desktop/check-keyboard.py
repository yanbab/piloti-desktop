#!/usr/bin/env python3
"""Repair the keyboard of a compositor config before the session starts.

The compositor ends at startup on a keymap xkb cannot compile (or on a
`input.keyboard` it refuses), which drops the user back to the login screen.
This compiles each keymap with the same library, libxkbcommon, and repairs what
fails: first without the variant, then with the layout alone, else the keymap is
dropped. The file is only rewritten when something is wrong, after a copy to
`<config>.invalid-<date>`.

Usage: check-keyboard.py <config.json> <default.json>
"""

import ctypes
import json
import os
import shutil
import sys
import time

TEXT_FIELDS = ("xkb_rules", "xkb_model", "xkb_layout", "xkb_variant")
KEYMAP_FIELDS = ("name",) + TEXT_FIELDS + ("xkb_options",)
LAST_RESORT = [{"name": "us", "xkb_layout": "us"}]


def log(message):
    print(f"piloti: keyboard: {message}", file=sys.stderr)


class RuleNames(ctypes.Structure):
    _fields_ = [(name, ctypes.c_char_p) for name in ("rules", "model", "layout", "variant", "options")]


def xkb_compiler():
    """A function telling whether xkb compiles a keymap entry."""
    lib = ctypes.CDLL("libxkbcommon.so.0")
    lib.xkb_context_new.restype = ctypes.c_void_p
    lib.xkb_context_new.argtypes = [ctypes.c_int]
    lib.xkb_keymap_new_from_names.restype = ctypes.c_void_p
    lib.xkb_keymap_new_from_names.argtypes = [ctypes.c_void_p, ctypes.POINTER(RuleNames), ctypes.c_int]
    lib.xkb_keymap_unref.argtypes = [ctypes.c_void_p]
    context = lib.xkb_context_new(0)

    def compiles(keymap):
        names = RuleNames(
            keymap.get("xkb_rules", "").encode(),
            keymap.get("xkb_model", "").encode(),
            keymap.get("xkb_layout", "us").encode(),
            keymap.get("xkb_variant", "").encode(),
            ",".join(keymap.get("xkb_options", [])).encode(),
        )
        compiled = lib.xkb_keymap_new_from_names(context, ctypes.byref(names), 0)
        if compiled:
            lib.xkb_keymap_unref(compiled)
        return bool(compiled)

    return compiles


def cleaned(raw):
    """The entry with only the fields, and types, the compositor accepts."""
    keymap = {key: raw[key] for key in KEYMAP_FIELDS if key in raw}
    for key in ("name",) + TEXT_FIELDS:
        if key in keymap and not isinstance(keymap[key], str):
            del keymap[key]
    if keymap.get("xkb_layout", "us").strip() == "":
        del keymap["xkb_layout"]
    if "xkb_options" in keymap:
        options = keymap["xkb_options"]
        keymap["xkb_options"] = [
            option for option in (options if isinstance(options, list) else [])
            if isinstance(option, str) and option.strip()
        ]
    return keymap


def usable(keymap, compiles):
    """The entry, or the closest to it that compiles; None if none does."""
    layout = keymap.get("xkb_layout", "us")
    without_variant = {key: value for key, value in keymap.items() if key != "xkb_variant"}
    layout_only = {"name": keymap.get("name", layout), "xkb_layout": layout}
    return next((k for k in (keymap, without_variant, layout_only) if compiles(k)), None)


def named(keymaps):
    """The entries with the unique, unpadded names the compositor requires."""
    taken = {"next"}
    result = []
    for keymap in keymaps:
        base = keymap.get("name", "").strip() or keymap.get("xkb_layout", "us")
        name, n = base, 2
        while name in taken:
            name, n = f"{base}-{n}", n + 1
        taken.add(name)
        result.append({**keymap, "name": name})
    return result


def repaired_list(entries, compiles):
    found = (usable(cleaned(raw), compiles) for raw in entries if isinstance(raw, dict))
    return named([keymap for keymap in found if keymap])


def repaired(config, default_path, compiles):
    """The config with a keyboard the compositor can start on."""
    keyboard = config.get("input", {}).get("keyboard")
    if keyboard is None:
        return config
    if not isinstance(keyboard, dict):
        keyboard = {}
    entries = keyboard.get("keymaps")
    if isinstance(entries, list) and entries:
        keymaps = repaired_list(entries, compiles)
        # The compositor refuses xkb_* fields beside `keymaps`.
        rest = {k: v for k, v in keyboard.items() if k not in KEYMAP_FIELDS[1:]}
        fixed = {**rest, "keymaps": keymaps or fallback_keymaps(default_path, compiles)}
    else:
        single = cleaned({k: v for k, v in keyboard.items() if k != "keymaps"})
        found = usable(single, compiles) or {"xkb_layout": "us"}
        found.pop("name", None)
        rest = {k: v for k, v in keyboard.items() if k not in KEYMAP_FIELDS and (k != "keymaps" or v == [])}
        fixed = {**rest, **found}
    return {**config, "input": {**config["input"], "keyboard": fixed}}


def fallback_keymaps(default_path, compiles):
    try:
        with open(default_path, encoding="utf-8") as file:
            entries = json.load(file)["input"]["keyboard"]["keymaps"]
        return repaired_list(entries, compiles) or LAST_RESORT
    except (OSError, ValueError, KeyError, TypeError):
        return LAST_RESORT


def read(path):
    with open(path, encoding="utf-8") as file:
        config = json.load(file)
    if not isinstance(config, dict) or not isinstance(config.get("input", {}), dict):
        raise ValueError("not a config object")
    return config


def replace(path, text):
    backup = f"{path}.invalid-{time.strftime('%Y%m%d-%H%M%S')}"
    shutil.copy2(path, backup)
    with open(f"{path}.new", "w", encoding="utf-8") as file:
        file.write(text)
    os.replace(f"{path}.new", path)
    return backup


def main(path, default_path):
    if not os.path.isfile(path):
        return
    try:
        config = read(path)
    except ValueError as error:
        # The compositor cannot start on it either: use the packaged one.
        if os.path.isfile(default_path):
            with open(default_path, encoding="utf-8") as file:
                backup = replace(path, file.read())
            log(f"{path} cannot be read ({error}); the default is used, yours is in {backup}")
        return
    fixed = repaired(config, default_path, xkb_compiler())
    if fixed != config:
        backup = replace(path, json.dumps(fixed, indent=2, ensure_ascii=False) + "\n")
        log(f"{path} had a keyboard the desktop cannot start on; repaired, yours is in {backup}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
