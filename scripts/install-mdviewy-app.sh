#!/bin/bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="$(cargo metadata --format-version 1 --no-deps --manifest-path "$ROOT_DIR/Cargo.toml" 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin)["target_directory"])' 2>/dev/null || true)"
TARGET_DIR="${TARGET_DIR:-${CARGO_TARGET_DIR:-$ROOT_DIR/target}}"
SOURCE_APP="$TARGET_DIR/release/bundle/macos/MDMaster.app"
DEST_DIR="${DEST_DIR:-/Applications}"
DEST_APP="$DEST_DIR/MDMaster.app"
LEGACY_APP="$DEST_DIR/mdviewy.app"
LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"

for running_app in "$DEST_APP" "$LEGACY_APP"; do
  if [[ -d "$running_app" ]] && pgrep -f "^$running_app/Contents/MacOS/" >/dev/null; then
    echo "Quit MDMaster ($running_app) before replacing the running application." >&2
    exit 1
  fi
done

if [[ ! -d "$SOURCE_APP" ]]; then
  echo "Missing app bundle: $SOURCE_APP"
  echo "Build it first with: yarn build:desktop"
  exit 1
fi

mkdir -p "$DEST_DIR"
stage="$(mktemp -d "$DEST_DIR/.mdmaster-install.XXXXXX")"
candidate="$stage/MDMaster.app"
ditto "$SOURCE_APP" "$candidate"
xattr -cr "$candidate"
codesign --force --deep --sign - --identifier com.supersynergy.mdviewy "$candidate"
codesign --verify --deep --strict "$candidate"

backup_dir="${BACKUP_DIR:-$HOME/Library/Application Support/com.supersynergy.mdviewy/backups}/install-$(date +%Y%m%d-%H%M%S)"
moved_legacy=""
moved_existing=""

if [[ -e "$LEGACY_APP" ]]; then
  [[ ! -L "$LEGACY_APP" && "$(plutil -extract CFBundleIdentifier raw "$LEGACY_APP/Contents/Info.plist")" == com.supersynergy.mdviewy ]] || { echo "Unexpected legacy target at $LEGACY_APP; aborting." >&2; rm -rf "$stage"; exit 1; }
  mkdir -p "$backup_dir"
  mv "$LEGACY_APP" "$backup_dir/mdviewy.app"
  moved_legacy="$backup_dir/mdviewy.app"
  "$LSREGISTER" -u "$LEGACY_APP" >/dev/null 2>&1 || true
fi

if [[ -e "$DEST_APP" ]]; then
  [[ ! -L "$DEST_APP" && "$(plutil -extract CFBundleIdentifier raw "$DEST_APP/Contents/Info.plist")" == com.supersynergy.mdviewy ]] || { echo "Unexpected install target at $DEST_APP; aborting." >&2; rm -rf "$stage"; exit 1; }
  mkdir -p "$backup_dir"
  mv "$DEST_APP" "$backup_dir/MDMaster.app"
  moved_existing="$backup_dir/MDMaster.app"
fi

if ! mv "$candidate" "$DEST_APP"; then
  [[ -n "$moved_existing" ]] && mv "$moved_existing" "$DEST_APP"
  [[ -n "$moved_legacy" ]] && mv "$moved_legacy" "$LEGACY_APP"
  rm -rf "$stage"
  exit 1
fi
rmdir "$stage"

"$LSREGISTER" -f "$DEST_APP" || true

# Install CLI launchers into ~/.local/bin (both canonical `mdmaster` and `mdviewy` alias)
LOCAL_BIN="${LOCAL_BIN:-$HOME/.local/bin}"
mkdir -p "$LOCAL_BIN"
if [[ -f "$LOCAL_BIN/mdviewy" && ! -L "$LOCAL_BIN/mdviewy" ]]; then
  mkdir -p "$backup_dir"
  mv "$LOCAL_BIN/mdviewy" "$backup_dir/mdviewy.bin.bak"
fi
install -m 755 "$ROOT_DIR/scripts/mdmaster" "$LOCAL_BIN/mdmaster"
ln -sf "$LOCAL_BIN/mdmaster" "$LOCAL_BIN/mdviewy"

echo "Installed MDMaster to: $DEST_APP"
echo "Installed CLI launchers: $LOCAL_BIN/mdmaster (alias: $LOCAL_BIN/mdviewy)"
if [[ -d "$backup_dir" ]]; then
  echo "Previous installation backed up for rollback: $backup_dir"
fi
echo "Raycast/Spotlight should find it as: MDMaster"
