#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
APK_RELATIVE_PATH="app/build/outputs/apk/release/healthManager-v1.0.0-release.apk"
APK_SOURCE_PATH="$ANDROID_DIR/$APK_RELATIVE_PATH"
APK_TARGET_PATH="$ROOT_DIR/healthManager-v1.0.0-release.apk"

cd "$ROOT_DIR"

npm run build

if [ ! -f "$ANDROID_DIR/settings.gradle" ] && [ ! -f "$ANDROID_DIR/settings.gradle.kts" ]; then
  echo "Android 工程缺少 settings.gradle 或 settings.gradle.kts，无法执行正式构建。" >&2
  echo "当前可用 APK: $APK_SOURCE_PATH" >&2
  exit 1
fi

if [ ! -f "$ANDROID_DIR/build.gradle" ] && [ ! -f "$ANDROID_DIR/build.gradle.kts" ]; then
  echo "Android 工程缺少 build.gradle 或 build.gradle.kts，无法执行正式构建。" >&2
  echo "当前可用 APK: $APK_SOURCE_PATH" >&2
  exit 1
fi

if [ ! -x "$ANDROID_DIR/gradlew" ]; then
  echo "Android 工程缺少可执行的 gradlew，无法执行正式构建。" >&2
  echo "当前可用 APK: $APK_SOURCE_PATH" >&2
  exit 1
fi

"$ANDROID_DIR/gradlew" -p "$ANDROID_DIR" assembleRelease

if [ ! -f "$APK_SOURCE_PATH" ]; then
  echo "未找到 release APK: $APK_SOURCE_PATH" >&2
  exit 1
fi

cp "$APK_SOURCE_PATH" "$APK_TARGET_PATH"
echo "Release 包已生成: $APK_TARGET_PATH"
