#!/usr/bin/env python3
"""Write a user's first Domicile config, with the system keyboard first.

Usage: system-keyboard.py DEFAULT_CONFIG OUTPUT [/etc/default/keyboard]

The compositor starts on its first keymap: take the layouts the installer wrote
to /etc/default/keyboard, then those of the packaged config.
"""
import json
import re
import sys


def system_keymaps(path):
    values = {}
    try:
        with open(path, encoding="utf-8", errors="ignore") as file:
            for line in file:
                match = re.match(r'\s*(XKB\w+)\s*=\s*"?([^"#\n]*)', line)
                if match:
                    values[match[1]] = match[2].strip()
    except OSError:
        return []
    variants = values.get("XKBVARIANT", "").split(",")
    options = [o.strip() for o in values.get("XKBOPTIONS", "").split(",") if o.strip()]
    keymaps = []
    for index, layout in enumerate(values.get("XKBLAYOUT", "").split(",")):
        layout = layout.strip()
        if not layout:
            continue
        keymap = {"xkb_layout": layout}
        variant = variants[index].strip() if index < len(variants) else ""
        if variant:
            keymap["xkb_variant"] = variant
        if values.get("XKBMODEL"):
            keymap["xkb_model"] = values["XKBMODEL"]
        if options:
            keymap["xkb_options"] = options
        keymaps.append(keymap)
    return keymaps


def merged(first, rest):
    result, seen, names = [], set(), set()
    for keymap in first + rest:
        layout, variant = keymap.get("xkb_layout", ""), keymap.get("xkb_variant", "")
        if (layout, variant) in seen:
            continue
        seen.add((layout, variant))
        base = f"{layout}-{variant}" if variant else layout
        name, n = base, 2
        while name in names:
            name, n = f"{base}-{n}", n + 1
        names.add(name)
        result.append({"name": name, **{k: v for k, v in keymap.items() if k != "name"}})
    return result


def main(default_path, output, system_path="/etc/default/keyboard"):
    with open(default_path, encoding="utf-8") as file:
        config = json.load(file)
    keyboard = config["input"]["keyboard"]
    keyboard["keymaps"] = merged(system_keymaps(system_path), keyboard["keymaps"])
    with open(output, "w", encoding="utf-8") as file:
        file.write(json.dumps(config, indent=2) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:])
