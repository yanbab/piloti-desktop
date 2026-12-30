#!/usr/bin/env bash
# Builds a signed static APT repository (Packages, Release, Release.gpg, InRelease)
# from the latest GitHub release .deb assets (or PILOTI_APT_LOCAL_DEBS_DIR).
# Intended to be published at https://yanbab.github.io/piloti-desktop/apt.
set -euo pipefail

OUT_DIR="${1:-_site/apt}"
REPO="${GITHUB_REPOSITORY:-yanbab/piloti-desktop}"

if [ -z "${APT_GPG_PRIVATE_KEY:-}" ]; then
  echo "APT_GPG_PRIVATE_KEY is not set; skipping APT repository build."
  exit 0
fi

GNUPGHOME="$(mktemp -d)"
chmod 700 "$GNUPGHOME"
export GNUPGHOME
trap 'rm -rf "$GNUPGHOME"' EXIT

printf '%s\n' "$APT_GPG_PRIVATE_KEY" | gpg --batch --import

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR/pool/main" "$OUT_DIR/dists/current/main/binary-amd64"

if [ -n "${PILOTI_APT_LOCAL_DEBS_DIR:-}" ]; then
  cp "$PILOTI_APT_LOCAL_DEBS_DIR"/*.deb "$OUT_DIR/pool/main/" 2>/dev/null || true
else
  python3 - "$REPO" "$OUT_DIR/pool/main" <<'PY'
import json
import os
import sys
import urllib.request

repo, dest_dir = sys.argv[1], sys.argv[2]
token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or ""
headers = {
    "Accept": "application/vnd.github+json",
    "User-Agent": "piloti-desktop-apt-builder",
}
if token:
    headers["Authorization"] = f"Bearer {token}"

api_url = f"https://api.github.com/repos/{repo}/releases?per_page=10"
req = urllib.request.Request(api_url, headers=headers)
with urllib.request.urlopen(req, timeout=30) as resp:
    releases = json.loads(resp.read().decode("utf-8"))

downloaded = {}
for rel in releases:
    if rel.get("draft") or rel.get("prerelease"):
        continue
    for asset in rel.get("assets", []):
        name = asset.get("name", "")
        url = asset.get("browser_download_url", "")
        if not url:
            continue
        if "piloti" not in downloaded and name.startswith("piloti-desktop_") and name.endswith("_all.deb"):
            downloaded["piloti"] = (name, url)
        elif "xwayland-satellite" not in downloaded and name.startswith("xwayland-satellite_") and name.endswith("_amd64.deb"):
            downloaded["xwayland-satellite"] = (name, url)
        else:
            # The icon-theme debs (scripts/build-icon-debs.mjs): the newest release that has each.
            pkg = name.split("_")[0]
            if pkg in ("morewaita-icon-theme", "adwaita-colors-icon-theme", "morewaita-colors-icon-theme") and pkg not in downloaded and name.endswith("_all.deb"):
                downloaded[pkg] = (name, url)

if not downloaded:
    sys.stderr.write(f"No .deb assets found in published releases of {repo}\n")
    sys.exit(1)

for key, (name, url) in downloaded.items():
    out_path = os.path.join(dest_dir, name)
    print(f"Downloading {name} ({key})...")
    dl_req = urllib.request.Request(url, headers={"User-Agent": "piloti-desktop-apt-builder"})
    with urllib.request.urlopen(dl_req, timeout=120) as r, open(out_path, "wb") as f:
        while True:
            chunk = r.read(65536)
            if not chunk:
                break
            f.write(chunk)
PY
fi

shopt -s nullglob
debs=("$OUT_DIR/pool/main/"*.deb)
if [ ${#debs[@]} -eq 0 ]; then
  echo "No .deb packages found in $OUT_DIR/pool/main" >&2
  exit 1
fi

gpg --batch --yes --armor --export > "$OUT_DIR/piloti.asc"
gpg --batch --yes --export > "$OUT_DIR/piloti.gpg"

(
  cd "$OUT_DIR"
  dpkg-scanpackages --multiversion pool/main > dists/current/main/binary-amd64/Packages
  gzip -9c dists/current/main/binary-amd64/Packages > dists/current/main/binary-amd64/Packages.gz

  apt-ftparchive \
    -o APT::FTPArchive::Release::Origin="Piloti Desktop" \
    -o APT::FTPArchive::Release::Label="Piloti Desktop" \
    -o APT::FTPArchive::Release::Suite="current" \
    -o APT::FTPArchive::Release::Codename="current" \
    -o APT::FTPArchive::Release::Architectures="amd64" \
    -o APT::FTPArchive::Release::Components="main" \
    -o APT::FTPArchive::Release::Description="Piloti Desktop APT repository" \
    release dists/current > dists/current/Release

  gpg_sign_args=(--batch --yes --digest-algo SHA256)
  if [ -n "${APT_GPG_PASSPHRASE:-}" ]; then
    gpg_sign_args+=(--pinentry-mode loopback --passphrase-fd 0)
    printf '%s\n' "$APT_GPG_PASSPHRASE" | gpg "${gpg_sign_args[@]}" --armor --detach-sign -o dists/current/Release.gpg dists/current/Release
    printf '%s\n' "$APT_GPG_PASSPHRASE" | gpg "${gpg_sign_args[@]}" --clearsign -o dists/current/InRelease dists/current/Release
  else
    gpg "${gpg_sign_args[@]}" --armor --detach-sign -o dists/current/Release.gpg dists/current/Release
    gpg "${gpg_sign_args[@]}" --clearsign -o dists/current/InRelease dists/current/Release
  fi
)

pkg_list=""
for deb in "${debs[@]}"; do
  pkg_list="${pkg_list}    <li><code>$(basename "$deb")</code></li>\n"
done

cat > "$OUT_DIR/index.html" <<HTML
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Piloti Desktop APT Repository</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 720px; margin: 3rem auto; padding: 0 1rem; line-height: 1.5; }
    pre { background: #f4f4f6; padding: 1rem; border-radius: 8px; overflow-x: auto; }
  </style>
</head>
<body>
  <h1>Piloti Desktop APT Repository</h1>
  <p>Install the keyring and source (already included in <code>piloti-desktop</code>):</p>
  <pre><code>curl -fsSL https://yanbab.github.io/piloti-desktop/apt/piloti.gpg | sudo tee /usr/share/keyrings/piloti-archive-keyring.gpg &gt;/dev/null
sudo tee /etc/apt/sources.list.d/piloti.sources &lt;&lt;'EOF'
Types: deb
URIs: https://yanbab.github.io/piloti-desktop/apt
Suites: current
Components: main
Architectures: amd64
Signed-By: /usr/share/keyrings/piloti-archive-keyring.gpg
EOF
sudo apt update &amp;&amp; sudo apt install piloti-desktop</code></pre>
  <h2>Packages in pool/main</h2>
  <ul>
$(printf '%b' "$pkg_list")  </ul>
</body>
</html>
HTML

echo "Built signed APT repository in $OUT_DIR (${#debs[@]} packages)."

