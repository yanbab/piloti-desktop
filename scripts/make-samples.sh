#!/bin/sh
# make-samples.sh <folder>: sample files of many kinds to try icons, thumbnails,
# "Open with", packages, media and odd names in Folders and on the Desktop.
# Mac only (say, afconvert, sips, hdiutil, soffice are optional: what is missing
# is skipped). Then copy it to the VM:  scp -r <folder> yanbab@<vm>:~/Samples
set -eu
out="${1:?folder}"
rm -rf "$out"; mkdir -p "$out"/{Documents,Images,Audio,Packages,Archives,Code,Odd\ names,Many}
cd "$out"

# --- Text and data ---------------------------------------------------------
cd Documents
printf 'Plain text.\nSecond line, with accents: éàü ñ 日本語.\n' > notes.txt
printf '# Title\n\nSome **bold**, a [link](https://example.com) and a list:\n\n- one\n- two\n' > readme.md
printf 'name,age,city\nAda,36,London\nLinus,55,Portland\n' > people.csv
printf 'name\tage\nAda\t36\n' > people.tsv
printf '{"name":"Piloti","list":[1,2,3],"nested":{"ok":true}}\n' > data.json
printf '<?xml version="1.0"?>\n<root><item id="1">One</item></root>\n' > data.xml
printf 'name: Piloti\nitems:\n  - one\n  - two\n' > config.yaml
printf '[section]\nkey = value\n' > settings.ini
printf 'title = "Piloti"\n[owner]\nname = "Ada"\n' > config.toml
printf '<!doctype html>\n<title>Sample</title>\n<h1>Hello</h1>\n<p>A page.</p>\n' > page.html
printf 'BEGIN:VCARD\nVERSION:3.0\nFN:Ada Lovelace\nEMAIL:ada@example.com\nEND:VCARD\n' > contact.vcf
printf 'BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nSUMMARY:Meeting\nDTSTART:20270101T100000Z\nDTEND:20270101T110000Z\nEND:VEVENT\nEND:VCALENDAR\n' > event.ics
printf '1\n00:00:01,000 --> 00:00:03,000\nHello\n\n2\n00:00:04,000 --> 00:00:06,000\nWorld\n' > subtitles.srt
printf '2027-01-01 10:00:00 INFO started\n2027-01-01 10:00:01 ERROR failed\n' > app.log
printf '\\documentclass{article}\n\\begin{document}Hello\\end{document}\n' > paper.tex
if command -v soffice >/dev/null; then
  printf 'Sample document\n\nA paragraph of text.\n' > /tmp/sample-doc.txt
  for f in odt docx rtf pdf; do soffice --headless --convert-to "$f" --outdir . /tmp/sample-doc.txt >/dev/null 2>&1 || true; done
  for f in odt docx rtf pdf; do [ -f sample-doc.$f ] && mv sample-doc.$f document.$f; done
  printf 'item,qty\napple,3\npear,5\n' > /tmp/sample-sheet.csv
  for f in ods xlsx; do soffice --headless --convert-to "$f" --outdir . /tmp/sample-sheet.csv >/dev/null 2>&1 || true; done
  for f in ods xlsx; do [ -f sample-sheet.$f ] && mv sample-sheet.$f spreadsheet.$f; done
  printf 'Slide\n' > /tmp/sample-slide.odp.txt
  soffice --headless --convert-to odp --outdir . /tmp/sample-slide.odp.txt >/dev/null 2>&1 || true
  [ -f sample-slide.odp.odp ] && mv sample-slide.odp.odp presentation.odp
fi
[ -f document.pdf ] || cupsfilter notes.txt 2>/dev/null > document.pdf || true
cd ..

# --- Code ------------------------------------------------------------------
cd Code
printf '#!/bin/sh\necho "hello from a script"\n' > hello.sh; chmod +x hello.sh
printf '#!/bin/sh\necho "no extension"\n' > run-me; chmod +x run-me
printf 'print("hello")\n' > hello.py
printf 'console.log("hello");\n' > hello.js
printf 'const x: number = 1;\nexport default x;\n' > hello.ts
printf '#include <stdio.h>\nint main(void){puts("hi");return 0;}\n' > hello.c
printf 'package main\nfunc main() { println("hi") }\n' > hello.go
printf 'fn main() { println!("hi"); }\n' > hello.rs
printf 'public class Hello { public static void main(String[] a){ System.out.println("hi"); } }\n' > Hello.java
printf 'SELECT * FROM users WHERE id = 1;\n' > query.sql
printf 'body { color: #333; }\n' > style.css
printf '[Desktop Entry]\nType=Application\nName=Sample launcher\nExec=xterm\nIcon=utilities-terminal\n' > sample-launcher.desktop
cd ..

# --- Images ----------------------------------------------------------------
cd Images
python3 - <<'PY'
import struct, zlib
def png(path, w, h, pixel, alpha=False):
    rows = b"".join(b"\0" + b"".join(bytes(pixel(x, y)) for x in range(w)) for y in range(h))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6 if alpha else 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))
png("gradient.png", 256, 256, lambda x, y: (x, y, 128))
png("transparent.png", 128, 128, lambda x, y: (200, 60, 60, 255 if (x - 64) ** 2 + (y - 64) ** 2 < 3600 else 0), alpha=True)
png("large.png", 3000, 2000, lambda x, y: (x * 255 // 3000, y * 255 // 2000, 100))
png("tiny.png", 16, 16, lambda x, y: (255 * (x // 4 % 2), 128, 255 * (y // 4 % 2)))
png("icon-48.png", 48, 48, lambda x, y: (30, 120 + x, 200 - y))
open("icon.ico", "wb").write(struct.pack("<HHH", 0, 1, 1) + struct.pack("<BBBBHHII", 48, 48, 0, 0, 1, 32, len(open("icon-48.png", "rb").read()), 22) + open("icon-48.png", "rb").read())
open("vector.svg", "w").write('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="#3584e4"/><circle cx="100" cy="100" r="60" fill="#fff"/><text x="100" y="108" font-size="24" text-anchor="middle" fill="#3584e4">SVG</text></svg>\n')
# A two-frame animated GIF.
def gif():
    pal = bytes([255,0,0, 0,0,255, 255,255,255, 0,0,0])
    def frame(c):
        data = bytes([c] * 64)
        # LZW, minimum code size 2, uncompressed-style codes (clear before each).
        bits = []; 
        for b in data: bits += [(4, 3), (b, 3)]
        bits.append((5, 3))
        out = 0; n = 0; res = bytearray()
        for v, w in bits:
            out |= v << n; n += w
            while n >= 8: res.append(out & 255); out >>= 8; n -= 8
        if n: res.append(out & 255)
        sub = b"".join(bytes([len(res[i:i+255])]) + bytes(res[i:i+255]) for i in range(0, len(res), 255))
        return b"\x21\xf9\x04\x00\x32\x00\x00\x00" + b"\x2c\0\0\0\0\x08\0\x08\0\0\x02" + sub + b"\0"
    open("animated.gif", "wb").write(b"GIF89a" + struct.pack("<HHBBB", 8, 8, 0xf1, 0, 0) + pal + b"\x21\xff\x0bNETSCAPE2.0\x03\x01\0\0\0" + frame(0) + frame(1) + b";")
gif()
PY
if command -v sips >/dev/null; then
  sips -s format jpeg gradient.png --out photo.jpg >/dev/null 2>&1 || true
  sips -s format bmp gradient.png --out bitmap.bmp >/dev/null 2>&1 || true
  sips -s format tiff gradient.png --out scan.tiff >/dev/null 2>&1 || true
  sips -s format heic gradient.png --out phone.heic >/dev/null 2>&1 || true
fi
cd ..

# --- Audio -----------------------------------------------------------------
cd Audio
if command -v say >/dev/null && command -v afconvert >/dev/null; then
  say -o /tmp/sample-voice.aiff "This is a sample sound for the Piloti desktop. One, two, three." 2>/dev/null || true
  if [ -f /tmp/sample-voice.aiff ]; then
    afconvert -f WAVE -d LEI16 /tmp/sample-voice.aiff voice.wav 2>/dev/null || true
    afconvert -f m4af -d aac /tmp/sample-voice.aiff voice.m4a 2>/dev/null || true
    afconvert -f flac -d flac /tmp/sample-voice.aiff voice.flac 2>/dev/null || true
    cp /tmp/sample-voice.aiff voice.aiff
  fi
fi
cd ..

# --- Archives and packages --------------------------------------------------
cd Archives
mkdir -p /tmp/sample-tree/sub; printf 'one\n' > /tmp/sample-tree/a.txt; printf 'two\n' > /tmp/sample-tree/sub/b.txt
(cd /tmp && zip -qr "$OLDPWD/archive.zip" sample-tree && tar czf "$OLDPWD/archive.tar.gz" sample-tree && tar cJf "$OLDPWD/archive.tar.xz" sample-tree && tar cjf "$OLDPWD/archive.tar.bz2" sample-tree && tar cf "$OLDPWD/archive.tar" sample-tree)
printf 'compress me\n' > single.txt; gzip -k single.txt; bzip2 -k single.txt; xz -k single.txt 2>/dev/null || true; rm -f single.txt
command -v hdiutil >/dev/null && hdiutil makehybrid -quiet -iso -joliet -o sample.iso /tmp/sample-tree 2>/dev/null || true
cd ..
cd Packages
# A real, tiny .deb (installable, harmless): built with ar and tar.
mkdir -p /tmp/sample-deb/DEBIAN /tmp/sample-deb/usr/share/piloti-sample
printf 'Package: piloti-sample\nVersion: 1.0\nArchitecture: all\nMaintainer: Test <test@example.com>\nDescription: Sample package for Piloti tests\n' > /tmp/sample-deb/DEBIAN/control
printf 'hello\n' > /tmp/sample-deb/usr/share/piloti-sample/hello.txt
(cd /tmp/sample-deb && tar --format=ustar -czf /tmp/sample-control.tar.gz -C DEBIAN . && tar --format=ustar -czf /tmp/sample-data.tar.gz usr)
# The ar archive by hand: macOS's `ar` writes a format dpkg refuses.
python3 - <<'PY'
import os, time
members = [("debian-binary", b"2.0\n"), ("control.tar.gz", open("/tmp/sample-control.tar.gz", "rb").read()), ("data.tar.gz", open("/tmp/sample-data.tar.gz", "rb").read())]
out = b"!<arch>\n"
for name, data in members:
    out += f"{name + '/':<16}{int(time.time()):<12}0     0     100644  {len(data):<10}`\n".encode() + data + (b"\n" if len(data) % 2 else b"")
open("piloti-sample_1.0_all.deb", "wb").write(out)
PY
printf '[Flatpak Ref]\nTitle=Calculator\nName=org.gnome.Calculator\nBranch=stable\nIsRuntime=false\nUrl=https://dl.flathub.org/repo/\nRuntimeRepo=https://dl.flathub.org/repo/flathub.flatpakrepo\n' > org.gnome.Calculator.flatpakref
printf '[Flatpak Repo]\nTitle=Flathub\nUrl=https://dl.flathub.org/repo/\n' > flathub.flatpakrepo
ls ../../*.deb >/dev/null 2>&1 || true
cd ..

# --- Odd names and cases to try in Folders ----------------------------------
cd "Odd names"
: > empty.txt
printf 'x\n' > "name with spaces.txt"
printf 'x\n' > "accents éàü ñ ç.txt"
printf 'x\n' > "日本語のファイル.txt"
printf 'x\n' > "emoji 🎉.txt"
printf 'x\n' > "a-very-long-name-that-goes-on-and-on-and-on-to-test-how-names-are-cut-in-icon-view-and-list-view-columns.txt"
printf 'x\n' > ".hidden-file"; mkdir -p ".hidden-folder"
printf 'not really a picture\n' > "text-named-photo.jpg"
printf 'a PNG named with the wrong extension\n' > "wrong.pdf"
printf 'read only\n' > readonly.txt; chmod 444 readonly.txt
printf 'x\n' > UPPERCASE.TXT
ln -sf notes-missing.txt broken-link.txt
ln -sf ../Documents/notes.txt link-to-notes.txt
ln -sf ../Documents link-to-folder
mkdir -p "empty folder" "folder with spaces/inner"
mkdir -p very/deep/folder/tree/that/goes/down/far && printf 'x\n' > very/deep/folder/tree/that/goes/down/far/bottom.txt
mkfifo a-named-pipe 2>/dev/null || true
dd if=/dev/zero of=big-100MB.bin bs=1m count=100 2>/dev/null
cd ..

# --- A folder with many files (scrolling, sorting, search) ------------------
cd Many
i=1; while [ $i -le 300 ]; do printf 'file %s\n' "$i" > "file-$(printf %03d $i).txt"; i=$((i+1)); done
cd ..

echo "Samples in $out: $(find . -type f | wc -l | tr -d ' ') files"
echo "Not generated here: video, mp3, ogg, webp, avif (see scripts/README.md)."
