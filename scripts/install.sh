#!/usr/bin/env bash
# Installs, updates or uninstalls the standalone bundle on macOS or Linux.
# Download this script to a file and check that the download succeeded before running it.
set -euo pipefail

REPO="inprealpha/OpenChessCoach"
VERSION="latest"
ARCHIVE=""
UNINSTALL=0
NO_PATH=0
START=1
OS="$(uname -s)"
DATA_HOME="${XDG_DATA_HOME:-}"
case "$DATA_HOME" in /*) ;; *) DATA_HOME="$HOME/.local/share" ;; esac
INSTALL_DIR="${OPENCHESSCOACH_INSTALL_DIR:-$DATA_HOME/openchesscoach-app}"
BIN_DIR="${OPENCHESSCOACH_BIN_DIR:-$HOME/.local/bin}"
DATA_DIR="$DATA_HOME/ai-chess-coach"
if [ "$OS" = Darwin ]; then DATA_DIR="$HOME/Library/Application Support/ai-chess-coach"; fi
case "${CHESS_COACH_DATA_DIR:-}" in /*) DATA_DIR="$CHESS_COACH_DATA_DIR" ;; esac

fail() { echo "OpenChessCoach: $*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --version)     VERSION="${2:?--version needs a tag}"; shift 2 ;;
    --archive)     ARCHIVE="${2:?--archive needs a file}"; shift 2 ;;
    --install-dir) INSTALL_DIR="${2:?--install-dir needs a folder}"; shift 2 ;;
    --bin-dir)     BIN_DIR="${2:?--bin-dir needs a folder}"; shift 2 ;;
    --no-path)     NO_PATH=1; shift ;;
    --no-start)    START=0; shift ;;
    --uninstall)   UNINSTALL=1; shift ;;
    -h|--help)
      cat <<'USAGE'
Usage: install.sh [options]
  --version <tag>       Install a specific release tag (default: latest)
  --archive <path>      Use a trusted local .tar.gz instead of a verified download
  --install-dir <path>  Where to install the app bundle
  --bin-dir <path>      Where to put the launcher link (default: ~/.local/bin)
  --no-path             Leave shell settings alone
  --no-start            Install without starting the app
  --uninstall           Remove the app, its icon and its PATH entry, keeping your games and Player Profile
USAGE
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

INSTALL_DIR="${INSTALL_DIR%/}"
case "$INSTALL_DIR" in ''|/|.|..|*/.|*/..) fail "Choose a dedicated install folder." ;; esac
[ ! -L "$INSTALL_DIR" ] || fail "The install folder is a symbolic link. Choose a dedicated folder."
PARENT="$(dirname "$INSTALL_DIR")"
if [ "$UNINSTALL" -eq 0 ]; then mkdir -p "$PARENT" "$BIN_DIR"; fi
if [ -d "$PARENT" ]; then PARENT="$(cd -- "$PARENT" && pwd)"; fi
INSTALL_DIR="$PARENT/$(basename "$INSTALL_DIR")"
if [ -d "$BIN_DIR" ]; then BIN_DIR="$(cd -- "$BIN_DIR" && pwd)"; fi
LINK="$BIN_DIR/openchesscoach"
case "$BIN_DIR/" in "$INSTALL_DIR/"*) fail "Keep the launcher folder separate from the app." ;; esac
case "$DATA_DIR/" in "$INSTALL_DIR/"*) fail "Choose an install folder separate from your saved games." ;; esac

# Remove only a recognisable application. Never use an arbitrary --install-dir as a cleanup path.
OLD=""
if [ -e "$INSTALL_DIR" ]; then
  if [ ! -f "$INSTALL_DIR/openchesscoach" ] || [ ! -f "$INSTALL_DIR/app/package.json" ] ||
     ! grep -Eq '"name"[[:space:]]*:[[:space:]]*"openchesscoach"' "$INSTALL_DIR/app/package.json"; then
    fail "This folder already exists and is not an OpenChessCoach install. Choose another --install-dir."
  fi
  OLD="$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$INSTALL_DIR/app/package.json")"
  OLD="${OLD:-unknown}"
fi

# Asks a running app to stop. One that can't be asked, such as an older version, has to be stopped by hand.
stop_app() {
  local node="$INSTALL_DIR/runtime/node" exe
  [ -e "$node" ] || return 0
  "$INSTALL_DIR/openchesscoach" --stop >/dev/null 2>&1 || true
  if [ "$OS" = Linux ]; then
    for exe in /proc/[0-9]*/exe; do
      if [ "$exe" -ef "$node" ]; then fail "OpenChessCoach is running and could not be stopped from here. Press Ctrl+C in its terminal, then retry."; fi
    done
  elif command -v lsof >/dev/null && lsof -t "$node" >/dev/null 2>&1; then
    fail "OpenChessCoach is running and could not be stopped from here. Press Ctrl+C in its terminal, then retry."
  fi
}

# Match an active export exactly. A comment mentioning the folder is not a PATH entry.
case "${SHELL:-}" in
  */zsh) SHELL_RC="${ZDOTDIR:-$HOME}/.zshrc" ;;
  */bash)
    SHELL_RC="$HOME/.bashrc"
    if [ "$OS" = Darwin ]; then
      SHELL_RC="$HOME/.bash_profile"
      for rc in "$HOME/.bash_profile" "$HOME/.bash_login" "$HOME/.profile"; do
        if [ -f "$rc" ]; then SHELL_RC="$rc"; break; fi
      done
    fi
    ;;
  */fish) SHELL_RC="${XDG_CONFIG_HOME:-$HOME/.config}/fish/config.fish" ;;
  *) SHELL_RC="$HOME/.profile" ;;
esac
printf -v EXPORT_LINE 'export PATH=%q:"$PATH"' "$BIN_DIR"
if [ "$BIN_DIR" = "$HOME/.local/bin" ]; then EXPORT_LINE='export PATH="$HOME/.local/bin:$PATH"'; fi
# fish reads neither ~/.profile nor a POSIX export.
case "${SHELL:-}" in
  */fish)
    EXPORT_LINE='fish_add_path -p "$HOME/.local/bin"'
    if [ "$BIN_DIR" != "$HOME/.local/bin" ]; then
      quoted="${BIN_DIR//\\/\\\\}"
      EXPORT_LINE="fish_add_path -p '${quoted//\'/\\\'}'"
    fi
    ;;
esac
OWNED_LINE="$EXPORT_LINE # Added by OpenChessCoach"

# The icon that opens the app without a terminal. Made here, so macOS has no download to warn about.
if [ "$OS" = Darwin ]; then
  ICON="$HOME/Applications/OpenChessCoach.app"
  ICON_FILE="$ICON/Contents/MacOS/OpenChessCoach"
  ICON_PLACE="Launchpad and Spotlight"
else
  ICON="$DATA_HOME/applications/openchesscoach.desktop"
  ICON_FILE="$ICON"
  ICON_PLACE="your applications menu"
fi
ICON_MARK="# Opens the OpenChessCoach in $INSTALL_DIR"
owns_icon() { grep -Fxq -- "$ICON_MARK" "$ICON_FILE" 2>/dev/null; }

make_icon() {
  mkdir -p "$(dirname "$ICON_FILE")" || return 1
  if [ "$OS" = Darwin ]; then
    mkdir -p "$ICON/Contents/Resources" || return 1
    cp "$INSTALL_DIR/icon.icns" "$ICON/Contents/Resources/icon.icns" || return 1
    # Without the architectures, a Mac with Apple silicon asks to install Rosetta for a shell script.
    cat > "$ICON/Contents/Info.plist" <<PLIST || return 1
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>OpenChessCoach</string>
  <key>CFBundleIdentifier</key><string>io.github.inprealpha.openchesscoach</string>
  <key>CFBundleExecutable</key><string>OpenChessCoach</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$NEW</string>
  <key>LSArchitecturePriority</key><array><string>arm64</string><string>x86_64</string></array>
  <key>LSUIElement</key><true/>
</dict></plist>
PLIST
    printf '#!/bin/bash\n%s\nexec %q --icon\n' "$ICON_MARK" "$INSTALL_DIR/openchesscoach" > "$ICON_FILE" || return 1
    chmod 755 "$ICON_FILE"
  else
    # The desktop entry format wants these escaped inside a quoted path, and once more in the file.
    local path
    path="$(printf '%s' "$INSTALL_DIR/openchesscoach" | sed -e 's/[\\"`$]/\\&/g' -e 's/\\/\\\\/g' -e 's/%/%%/g')"
    printf '%s\n' "$ICON_MARK" '[Desktop Entry]' 'Type=Application' 'Name=OpenChessCoach' 'Comment=Practise with your own games' \
      "Exec=\"$path\" --icon" "Icon=$INSTALL_DIR/icon.png" 'Terminal=false' 'Categories=Game;BoardGame;' > "$ICON_FILE"
  fi
}

if [ "$UNINSTALL" -eq 1 ]; then
  stop_app
  # A version that never starts at login doesn't know this option.
  if [ -n "$OLD" ]; then "$INSTALL_DIR/openchesscoach" --not-at-login >/dev/null 2>&1 || true; fi
  if owns_icon; then rm -rf "$ICON"; echo "Removed its icon."; fi
  if [ -n "$OLD" ]; then
    rm -rf "$INSTALL_DIR"
    echo "Removed OpenChessCoach $OLD."
  else
    echo "OpenChessCoach is already removed from this folder."
  fi
  if [ -L "$LINK" ] && [ "$(readlink "$LINK")" = "$INSTALL_DIR/openchesscoach" ]; then rm -f "$LINK"; fi
  if [ "$NO_PATH" -eq 0 ] && [ ! -L "$SHELL_RC" ] && grep -Fxq "$OWNED_LINE" "$SHELL_RC" 2>/dev/null; then
    # Keep other edits and permissions. A user-written PATH line never matches our marker.
    edited="$(mktemp "$SHELL_RC.XXXXXXXX")"
    cp -p "$SHELL_RC" "$edited"
    OCC_LINE="$OWNED_LINE" awk '$0 != ENVIRON["OCC_LINE"]' "$SHELL_RC" > "$edited"
    mv "$edited" "$SHELL_RC"
    echo "Removed the OpenChessCoach PATH entry from $SHELL_RC."
  else
    echo "Shell settings unchanged."
  fi
  echo "Games and Player Profile kept in $DATA_DIR, unless you chose another folder. To remove them too, delete that folder."
  exit 0
fi

if [ -e "$LINK" ] || [ -L "$LINK" ]; then
  if [ ! -L "$LINK" ] || [ "$(readlink "$LINK")" != "$INSTALL_DIR/openchesscoach" ]; then
    fail "A different launcher exists at $LINK. Choose another --bin-dir."
  fi
fi

ARCH="$(uname -m)"
case "$OS" in
  Darwin)
    # Prefer native arm64 even when run inside a Rosetta terminal on Apple Silicon.
    if [ "$ARCH" = x86_64 ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = 1 ]; then ARCH=arm64; fi
    case "$ARCH" in
      arm64)  TARGET=darwin-arm64 ;;
      x86_64) TARGET=darwin-x64 ;;
      *) fail "Unsupported macOS architecture: $ARCH" ;;
    esac
    ;;
  Linux)
    if command -v ldd >/dev/null 2>&1 && ldd --version 2>&1 | grep -qi musl; then
      fail "Standalone Linux bundles require glibc. For musl, see the source instructions for Node.js 22.19 or newer."
    fi
    case "$ARCH" in
      x86_64|amd64)  TARGET=linux-x64 ;;
      aarch64|arm64) TARGET=linux-arm64 ;;
      *) fail "Unsupported Linux architecture: $ARCH" ;;
    esac
    ;;
  *) fail "Unsupported operating system: $OS" ;;
esac

download() {
  local url="$1" out="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fL --retry 3 --connect-timeout 20 "$url" -o "$out" || fail "Download failed. Check your connection and the release tag, then retry."
  elif command -v wget >/dev/null 2>&1; then
    wget --tries=3 --timeout=30 -O "$out" "$url" || fail "Download failed. Check your connection and the release tag, then retry."
  else
    fail "Please install curl and try again."
  fi
}

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    fail "Neither sha256sum nor shasum is available to verify the download."
  fi
}

# Stage beside the install, even when TMPDIR is on a different filesystem. Both moves are renames.
STAGE="$(mktemp -d "$PARENT/.occ.XXXXXXXX")"
cleanup() {
  trap - EXIT HUP INT TERM
  if [ -d "$STAGE/previous" ] && [ ! -e "$INSTALL_DIR" ]; then
    mv "$STAGE/previous" "$INSTALL_DIR" || { echo "Restore the previous app from $STAGE/previous" >&2; return 1; }
  fi
  rm -rf "$STAGE"
}
trap cleanup EXIT
trap 'exit 130' HUP INT TERM

ARCHIVE_NAME="openchesscoach-$TARGET.tar.gz"
echo "OpenChessCoach for $TARGET. Allow about 100 MB for the download and 400 MB for the new app, plus your saves."
if [ -n "$ARCHIVE" ]; then
  TAR_PATH="$ARCHIVE"
else
  if [ "$VERSION" = latest ]; then
    BASE_URL="https://github.com/$REPO/releases/latest/download"
  else
    BASE_URL="https://github.com/$REPO/releases/download/v${VERSION#v}"
  fi
  BASE_URL="${OPENCHESSCOACH_DOWNLOAD_URL:-$BASE_URL}" # For the release checks, before there is a release.
  TAR_PATH="$STAGE/$ARCHIVE_NAME"
  SUMS_PATH="$STAGE/SHA256SUMS.txt"
  echo "Downloading the release checksums and app..."
  download "$BASE_URL/SHA256SUMS.txt" "$SUMS_PATH"
  EXPECTED="$(awk -v f="$ARCHIVE_NAME" '$2 == f || $2 == "*"f {print tolower($1); exit}' "$SUMS_PATH")"
  [ -n "$EXPECTED" ] || fail "Missing checksum for $ARCHIVE_NAME. Check the release and retry."
  download "$BASE_URL/$ARCHIVE_NAME" "$TAR_PATH"
  echo "Verifying the download..."
  ACTUAL="$(sha256_file "$TAR_PATH" | tr '[:upper:]' '[:lower:]')"
  [ "$ACTUAL" = "$EXPECTED" ] || fail "Checksum mismatch for $ARCHIVE_NAME. Check the release and retry."
fi

echo "Unpacking the app. This can take several minutes..."
mkdir "$STAGE/extract"
tar -xzf "$TAR_PATH" -C "$STAGE/extract" || fail "Could not unpack the archive. Check free space and retry."
NEW_DIR="$STAGE/extract/openchesscoach"
[ -x "$NEW_DIR/openchesscoach" ] && [ -f "$NEW_DIR/app/package.json" ] || fail "This archive is incomplete. Download it again."
echo "Checking the launcher..."
RECEIPT="$("$NEW_DIR/openchesscoach" --version)" || fail "The new launcher failed its startup check. Your previous install is unchanged."
NEW="${RECEIPT#OpenChessCoach }"
[[ "$RECEIPT" = "OpenChessCoach "* && "$NEW" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-][a-zA-Z0-9.-]+)?$ ]] || fail "The new launcher did not report a version."
if [ "$VERSION" != latest ] && [ "$NEW" != "${VERSION#v}" ]; then fail "Requested $VERSION but the download contains $NEW. Check the release and retry."; fi

stop_app
if [ -n "$OLD" ]; then mv "$INSTALL_DIR" "$STAGE/previous"; fi
mv "$NEW_DIR" "$INSTALL_DIR"
if [ ! -L "$LINK" ]; then ln -s "$INSTALL_DIR/openchesscoach" "$LINK"; fi
if [ -z "$OLD" ]; then
  echo "Installed OpenChessCoach $NEW in $INSTALL_DIR."
elif [ "$OLD" = "$NEW" ]; then
  echo "Reinstalled OpenChessCoach $NEW in $INSTALL_DIR."
else
  echo "Updated OpenChessCoach from $OLD to $NEW in $INSTALL_DIR."
fi
echo "Games and Player Profile kept. Default data folder: $DATA_DIR"
if [ "$(command -v openchesscoach || true)" = "$LINK" ]; then
  echo "The launcher is already on PATH."
elif [ "$NO_PATH" -eq 0 ]; then
  if ! grep -Fxq -e "$OWNED_LINE" -e "$EXPORT_LINE" "$SHELL_RC" 2>/dev/null; then
    if mkdir -p "$(dirname "$SHELL_RC")" && printf '\n%s\n' "$OWNED_LINE" >> "$SHELL_RC"; then
      echo "Added $BIN_DIR to $SHELL_RC. Open a new terminal to use openchesscoach."
    else
      echo "Could not update $SHELL_RC. Use the full launcher path below." >&2
    fi
  else
    echo "PATH entry found in $SHELL_RC. Open a new terminal to use openchesscoach."
  fi
fi
if [ -e "$ICON" ] && ! owns_icon; then
  echo "Left $ICON alone. It belongs to another install." >&2
elif make_icon; then
  echo "Open it from $ICON_PLACE: OpenChessCoach."
else
  echo "Could not make an icon. Use the command below." >&2
fi
if [ "$START" -eq 1 ]; then
  "$INSTALL_DIR/openchesscoach" --background || fail "Installed, but the app did not start. The reason is above."
else
  printf 'Start it, with no account needed:\n  %q --background\n' "$LINK"
fi
