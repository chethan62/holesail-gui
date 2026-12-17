#!/usr/bin/env bash
# One-shot Linux install for holesail-gui.
#
# Builds the AppImage (worker assets + release bundle), installs it to
# ~/Applications, and writes the desktop entry + icon. Idempotent — safe to
# re-run after code changes.
#
# Usage:
#   scripts/install-linux.sh            # build + install
#   scripts/install-linux.sh --no-build # install the existing bundle
#
# Notes:
#   - The AppImage step needs no FUSE (APPIMAGE_EXTRACT_AND_RUN) and
#     NO_STRIP (linuxdeploy's bundled strip chokes on .relr.dyn).
#   - Installing over a RUNNING AppImage fails with "Text file busy" —
#     quit Holesail GUI (or `systemctl --user stop holesail-gui-app`)
#     before re-running.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="$HOME/Applications"
APPIMAGE_NAME="holesail-gui.AppImage"
BUNDLE_DIR="$REPO/src-tauri/target/release/bundle/appimage"

BUILD=1
[ "${1:-}" = "--no-build" ] && BUILD=0

if [ "$BUILD" = 1 ]; then
  cd "$REPO"
  node scripts/prepare-resources.mjs --bare
  NO_STRIP=1 APPIMAGE_EXTRACT_AND_RUN=1 npx tauri build --bundles appimage
fi

# `|| true` matters: under `set -euo pipefail` a failing command substitution
# exits the script here, so the "no AppImage" guard below would never run and
# `--no-build` with no build would fail silently instead of explaining itself.
APPIMAGE="$(ls -1t "$BUNDLE_DIR"/holesail-gui_*.AppImage 2>/dev/null | head -1 || true)"
[ -n "$APPIMAGE" ] || {
  echo "error: no AppImage in $BUNDLE_DIR — run without --no-build first" >&2
  exit 1
}

mkdir -p "$APP_DIR" "$HOME/.local/share/applications"

if ! cp "$APPIMAGE" "$APP_DIR/$APPIMAGE_NAME" 2>/tmp/hgui-install-err; then
  if grep -q 'Text file busy' /tmp/hgui-install-err; then
    echo "error: $APP_DIR/$APPIMAGE_NAME is running — quit Holesail GUI first" >&2
  else
    cat /tmp/hgui-install-err >&2
  fi
  rm -f /tmp/hgui-install-err
  exit 1
fi
rm -f /tmp/hgui-install-err

cp "$REPO/packaging/appimage/launch.sh" "$APP_DIR/launch.sh"
chmod +x "$APP_DIR/launch.sh"
cp "$REPO/src-tauri/icons/128x128@2x.png" "$APP_DIR/holesail-gui.png"
# Every size the theme can ask for: the panel wants 22px, and a lone 128px entry
# makes it downscale — the title-bar icon then reads as a blurry blob.
for s in 16 20 22 24 32 48 64 96 128; do
  install -Dm644 "$REPO/src-tauri/icons/${s}x${s}.png" \
    "$HOME/.local/share/icons/hicolor/${s}x${s}/apps/holesail-gui.png"
done
install -Dm644 "$REPO/src-tauri/icons/128x128@2x.png" \
  "$HOME/.local/share/icons/hicolor/256x256/apps/holesail-gui.png"

# One-time migration from the OLD launcher's unconditional XDG redirect
# ($APP_DIR/.local/config/io.holesail.gui) to the default XDG location —
# launch.sh now redirects only when $HOME is unwritable. Per-file merge:
# the target dir may already exist from pre-AppImage (dev) runs, so a
# whole-dir mv would skip; event logs are concatenated oldest-first.
OLD_STATE="$APP_DIR/.local/config/io.holesail.gui"
NEW_STATE="$HOME/.config/io.holesail.gui"
if [ -d "$OLD_STATE" ]; then
  mkdir -p "$NEW_STATE"
  for f in "$OLD_STATE"/*; do
    [ -e "$f" ] || continue
    base="$(basename "$f")"
    if [ ! -e "$NEW_STATE/$base" ]; then
      mv "$f" "$NEW_STATE/"
    elif [ "$base" = "event-log.txt" ]; then
      cat "$f" "$NEW_STATE/$base" > "$NEW_STATE/$base.merge" \
        && mv "$NEW_STATE/$base.merge" "$NEW_STATE/$base" && rm "$f"
    fi
  done
  rmdir "$OLD_STATE" 2>/dev/null || true
  echo "migrated app state: $OLD_STATE -> $NEW_STATE"
fi

sed "s|@APPDIR@|$APP_DIR|" "$REPO/packaging/appimage/holesail-gui.desktop" \
  > "$HOME/.local/share/applications/holesail-gui.desktop"

# Register the hs:// handler now, rather than leaving it to the app's first
# run (Tauri writes its own at runtime): someone who installs and is then sent
# an invite link has no handler until they launch the app. The desktop
# database refresh is not optional — a handler that nothing has indexed is
# ignored, which looks exactly like a dead link.
sed "s|@APPDIR@|$APP_DIR|" "$REPO/packaging/appimage/holesail-gui-handler.desktop" \
  > "$HOME/.local/share/applications/holesail-gui-handler.desktop"
update-desktop-database "$HOME/.local/share/applications" >/dev/null 2>&1 || true
if command -v kbuildsycoca6 >/dev/null 2>&1; then
  timeout -s KILL 60 kbuildsycoca6 >/dev/null 2>&1 || true
fi

echo "installed: $APP_DIR/$APPIMAGE_NAME"
echo "launcher:  $APP_DIR/launch.sh"
echo "menu:      $HOME/.local/share/applications/holesail-gui.desktop"
echo "run:       systemd-run --user --unit=holesail-gui-app $APP_DIR/launch.sh"
