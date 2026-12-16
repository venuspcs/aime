#!/bin/sh
# Build the AIME Flatpak bundle for this computer's CPU (x86_64 or aarch64).
#
# Needs: flatpak, flatpak-builder, and the freedesktop 25.08 runtime, SDK and
# Node 24 SDK extension from Flathub. The build downloads npm and pip packages,
# so it needs a network connection.
#
#   sh flatpak/build.sh            build for this CPU
#   sh flatpak/build.sh aarch64    name the target CPU (flatpak-builder builds for the CPU it runs on)
#
# Output: AIME-<version>-<arch>.flatpak and its line in SHA256SUMS, in the repo root.
set -eu

here=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
root=$(CDPATH= cd -- "$here/.." && pwd)
cd "$root"

arch=$(flatpak --default-arch)
if [ "$#" -ge 1 ] && [ "$1" != "$arch" ]; then
  echo "This computer is $arch. Build the $1 bundle on a $1 machine (for example a Raspberry Pi 5)." >&2
  exit 1
fi
case "$arch" in
  x86_64|aarch64) ;;
  *) echo "unsupported architecture: $arch" >&2; exit 1 ;;
esac

ver=$(python3 -c 'import json; print(json.load(open("package.json"))["version"])')

# Stamp the short commit into the bundle (the About tab shows it).
if [ -n "${AIME_BUILD:-}" ]; then
  id=$(printf '%s' "$AIME_BUILD" | tr -cd '0-9a-fA-F' | head -c 7)
else
  id=$(git -c safe.directory='*' rev-parse --short=7 HEAD 2>/dev/null || true)
fi
printf '%s\n' "$id" | grep -Eq '^[0-9a-f]{7}$' || { echo "cannot stamp a build id: '${id}'" >&2; exit 1; }
printf '%s\n' "$id" > BUILD

flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
flatpak install --user -y --noninteractive flathub \
  org.freedesktop.Platform//25.08 \
  org.freedesktop.Sdk//25.08 \
  org.freedesktop.Sdk.Extension.node24//25.08

flatpak-builder --user --force-clean --disable-rofiles-fuse --repo=flatpak/repo "flatpak/build-dir-$arch" flatpak/io.github.venuspcs.AIME.yml
out="AIME-$ver-$arch.flatpak"
flatpak build-bundle flatpak/repo "$out" io.github.venuspcs.AIME --runtime-repo=https://dl.flathub.org/repo/flathub.flatpakrepo
sha256sum "$out" | tee -a SHA256SUMS
rm -f BUILD
