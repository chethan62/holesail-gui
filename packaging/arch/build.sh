#!/usr/bin/env bash
# Builds an Arch Linux package (.pkg.tar.zst) for holesail-gui.
# Requires: the repo's npm deps installed, cargo toolchain, and `makepkg`.
set -euo pipefail
cd "$(dirname "$0")"
REPO_ROOT="$(cd ../.. && pwd)"

# pkgver must name the release this binary is built from; deriving it here is
# what stops it drifting (it sat at 0.1.0 through v0.12.7).
VER="$(node -p "require('$REPO_ROOT/package.json').version")"
sed -i "s/^pkgver=.*/pkgver=$VER/" ./PKGBUILD
echo "==> PKGBUILD pkgver=$VER"

echo "==> preparing resources (dist-resources/, bare runtime included)"
(cd "$REPO_ROOT" && node scripts/prepare-resources.mjs --bare >/dev/null)

echo "==> building unpatched release binary"
# force a relink: tauri's bundler patch (__TAURI_BUNDLE_TYPE__) persists in
# target/release after a `tauri build` with bundling; we need resource_dir to
# resolve to the exe dir (both binary + resources live in /usr/lib/holesail-gui)
(cd "$REPO_ROOT/src-tauri" && touch src/main.rs && cargo build --release >/dev/null)

echo "==> copying release binary + resources"
cp "$REPO_ROOT/src-tauri/target/release/holesail-gui" ./holesail-gui-bin
rm -f ./resources.tar.zst
(cd "$REPO_ROOT/dist-resources" && tar --zstd -cf "$OLDPWD/resources.tar.zst" service-worker.js worker node_modules bare)
cp "$REPO_ROOT/src-tauri/icons/128x128@2x.png" ./holesail-gui.png
mkdir -p icons && cp "$REPO_ROOT"/src-tauri/icons/{16x16,20x20,22x22,24x24,32x32,48x48,64x64,96x96,128x128,128x128@2x}.png icons/

echo "==> running makepkg"
makepkg -f
