#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SIGNING_ENV="${VITACORE_SIGNING_ENV:-$HOME/.config/vitacore-mobile/signing.env}"

if [ -f "$SIGNING_ENV" ]; then
  # shellcheck disable=SC1090
  source "$SIGNING_ENV"
else
  echo "Error: signing env not found at $SIGNING_ENV" >&2
  exit 1
fi

export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:/opt/homebrew/bin:$PATH"
export VITACORE_REQUIRE_RELEASE_SIGNING=true

VERSION_NAME="${VITACORE_VERSION_NAME:-$(node -p "require('$ROOT_DIR/package.json').version")}"
ARCHS="${REACT_NATIVE_ARCHITECTURES:-arm64-v8a}"

cd "$ROOT_DIR"
npx expo prebuild --platform android --no-install

cd "$ROOT_DIR/android"
./gradlew assembleRelease -PreactNativeArchitectures="$ARCHS"

APK_SRC="$ROOT_DIR/android/app/build/outputs/apk/release/app-release.apk"
APKSIGNER="$(ls -1 "$ANDROID_HOME"/build-tools/*/apksigner 2>/dev/null | sort -V | tail -n 1)"

if [ -z "$APKSIGNER" ]; then
  echo "Error: apksigner not found under $ANDROID_HOME/build-tools" >&2
  exit 1
fi

CERT_INFO="$("$APKSIGNER" verify --print-certs "$APK_SRC")"
echo "$CERT_INFO"
if echo "$CERT_INFO" | grep -qi "Android Debug"; then
  echo "Error: APK is still signed with Android Debug keystore!" >&2
  exit 1
fi
if ! echo "$CERT_INFO" | grep -q "CN=VitaCore Mobile"; then
  echo "Error: Unexpected signing certificate DN!" >&2
  exit 1
fi

mkdir -p "$ROOT_DIR/dist"
APK_DST="$ROOT_DIR/dist/VitaCore-v${VERSION_NAME}-android-arm64.apk"
cp "$APK_SRC" "$APK_DST"
(cd "$ROOT_DIR/dist" && shasum -a 256 "$(basename "$APK_DST")" > "$(basename "$APK_DST").sha256")

echo "Signed APK ready: $APK_DST"
cat "$APK_DST.sha256"
