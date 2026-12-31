#!/usr/bin/env bash
set -euo pipefail

# Custom macOS DMG packager for emxinh.house.
# - Deep ad-hoc signs the .app bundle (unless already signed by a Developer ID identity)
#   so macOS Apple Silicon never reports the bundle as "modified".
# - Uses modern `diskutil image` + `diskutil eject` on macOS 26+ (zero deprecation warnings)
#   with automatic fallback to `hdiutil` on older macOS releases.
# - Resolves the full POSIX path to the 2x Retina background image and verifies
#   `.DS_Store` contains `backgroundImageAlias`.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_NAME="emxinh.house"
APP_BUNDLE="${1:-$ROOT_DIR/src-tauri/target/release/bundle/macos/$APP_NAME.app}"
BG_IMAGE="$ROOT_DIR/src-tauri/installer/dmg-background.png"
VOL_ICON="$ROOT_DIR/src-tauri/icons/icon.icns"
OUT_DIR="${2:-$ROOT_DIR/src-tauri/target/release/bundle/dmg}"
VERSION="$(node -p "require('$ROOT_DIR/src-tauri/tauri.conf.json').version")"
ARCH="${3:-$(uname -m)}"
OUT_DMG="$OUT_DIR/${APP_NAME}_${VERSION}_${ARCH}.dmg"

MACOS_MAJOR="$(sw_vers -productVersion | cut -d. -f1)"
USE_DISKUTIL=0
if [[ "$MACOS_MAJOR" -ge 26 ]]; then
  USE_DISKUTIL=1
fi

if [[ ! -d "$APP_BUNDLE" ]]; then
  echo "App bundle not found at: $APP_BUNDLE" >&2
  echo "Run 'pnpm tauri build --bundles app' first." >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
STAGING_DIR="$(mktemp -d /tmp/emxinhhouse-dmg-stage.XXXXXX)"
RW_DMG="/tmp/emxinhhouse-rw-$$.dmg"
MOUNT_DIR=""

cleanup() {
  if [[ -n "$MOUNT_DIR" && -d "$MOUNT_DIR" ]]; then
    if [[ "$USE_DISKUTIL" -eq 1 ]]; then
      diskutil eject "$MOUNT_DIR" >/dev/null 2>&1 || true
    else
      hdiutil detach "$MOUNT_DIR" -force >/dev/null 2>&1 || true
    fi
  fi
  rm -rf "$STAGING_DIR" "$RW_DMG"
}
trap cleanup EXIT

# Copy .app preserving symlinks/permissions, strip extended attributes, and seal signature cleanly
ditto "$APP_BUNDLE" "$STAGING_DIR/$APP_NAME.app"
xattr -cr "$STAGING_DIR/$APP_NAME.app" 2>/dev/null || true

if [[ -n "${APPLE_SIGNING_IDENTITY:-}" ]]; then
  codesign --force --deep --options runtime --sign "$APPLE_SIGNING_IDENTITY" "$STAGING_DIR/$APP_NAME.app"
else
  codesign --force --deep --sign - --timestamp=none "$STAGING_DIR/$APP_NAME.app"
fi
codesign --verify --deep --strict "$STAGING_DIR/$APP_NAME.app"
echo "Verified code signature for $APP_NAME.app"

ln -s /Applications "$STAGING_DIR/Applications"
mkdir -p "$STAGING_DIR/.background"
cp "$BG_IMAGE" "$STAGING_DIR/.background/dmg-background.png"
xattr -c "$STAGING_DIR/.background/dmg-background.png" 2>/dev/null || true

if [[ -f "$VOL_ICON" ]]; then
  cp "$VOL_ICON" "$STAGING_DIR/.VolumeIcon.icns"
fi

SIZE_KB="$(du -sk "$STAGING_DIR" | awk '{print $1}')"
SIZE_MB="$((SIZE_KB / 1024 + 40))"

rm -f "$RW_DMG" "$OUT_DMG"

if [[ "$USE_DISKUTIL" -eq 1 ]]; then
  diskutil image create blank --format RAW --size "${SIZE_MB}MiB" \
    --volumeName "$APP_NAME" -fs APFS "$RW_DMG" >/dev/null

  ATTACH_PLIST="$(diskutil image attach --plist "$RW_DMG")"
  MOUNT_DIR="$(node -e '
    const xml = process.argv[1];
    const m = xml.match(/<key>mount-point<\/key>\s*<string>([^<]+)<\/string>/i)
      || xml.match(/<key>MountPoint<\/key>\s*<string>([^<]+)<\/string>/i)
      || xml.match(/<string>(\/Volumes\/[^<]+)<\/string>/);
    if (m) process.stdout.write(m[1]);
  ' "$ATTACH_PLIST")"
  if [[ -z "$MOUNT_DIR" ]]; then
    MOUNT_DIR="/Volumes/$APP_NAME"
  fi

  ditto "$STAGING_DIR" "$MOUNT_DIR"
else
  hdiutil create -srcfolder "$STAGING_DIR" -volname "$APP_NAME" -fs HFS+ \
    -fsargs "-c c=64,a=16,e=16" -format UDRW -size "${SIZE_MB}m" "$RW_DMG" >/dev/null

  ATTACH_OUT="$(hdiutil attach -readwrite -noverify "$RW_DMG")"
  MOUNT_DIR="$(echo "$ATTACH_OUT" | awk -F'\t' '/\/Volumes\// {print $NF; exit}')"
fi

VOL_BASENAME="$(basename "$MOUNT_DIR")"

if [[ -f "$MOUNT_DIR/.VolumeIcon.icns" ]] && command -v SetFile >/dev/null 2>&1; then
  SetFile -a C "$MOUNT_DIR" 2>/dev/null || true
  SetFile -a V "$MOUNT_DIR/.VolumeIcon.icns" 2>/dev/null || true
fi

sleep 1

BG_POSIX="$MOUNT_DIR/.background/dmg-background.png"

osascript <<EOF || echo "Warning: Finder AppleScript layout skipped (headless runner?)" >&2
tell application "Finder"
  tell disk "$VOL_BASENAME"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set the bounds of container window to {200, 140, 960, 600}
    set viewOptions to the icon view options of container window
    set arrangement of viewOptions to not arranged
    set icon size of viewOptions to 104
    set text size of viewOptions to 13
    set background picture of viewOptions to (POSIX file "$BG_POSIX" as alias)
    set position of item "$APP_NAME.app" of container window to {205, 230}
    set position of item "Applications" of container window to {555, 230}
    update without registering applications
    delay 2
    close
    open
    delay 2
    close
  end tell
end tell
EOF

sync
sleep 2

if command -v SetFile >/dev/null 2>&1; then
  SetFile -a V "$MOUNT_DIR/.background" 2>/dev/null || true
fi

if strings "$MOUNT_DIR/.DS_Store" 2>/dev/null | grep -q "backgroundImageAlias"; then
  echo "Verified: .DS_Store contains backgroundImageAlias"
else
  echo "Warning: backgroundImageAlias not detected in .DS_Store" >&2
fi

if [[ "$USE_DISKUTIL" -eq 1 ]]; then
  diskutil eject "$MOUNT_DIR" >/dev/null
  MOUNT_DIR=""

  diskutil image create from --format UDZO "$RW_DMG" "$OUT_DMG" >/dev/null
else
  hdiutil detach "$MOUNT_DIR" >/dev/null
  MOUNT_DIR=""

  hdiutil convert "$RW_DMG" -format UDZO -imagekey zlib-level=9 -o "$OUT_DMG" >/dev/null
fi

echo "Built DMG: $OUT_DMG"
