---
name: android-pack
description: Use when the user mentions "打包", "打一个包", "编译APK", "生成APK", "build APK", "release APK" or requests an Android APK build. Covers the full chain from web assets to signed release APK.
---

# Android APK 打包

Capacitor 构建的 Android 项目，纯 HTML/CSS/JS web 资产打包为 release APK。

## 流程

1. **环境检查与设置**

   ```sh
   # 持久化工具目录（勿放 /tmp，重启会被清理）
   TOOLS_DIR=/home/chengbang/tools

   # 检查 Node >= 20（Capacitor CLI 要求）
   NODE_VER=$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)
   if [ "$NODE_VER" -lt 20 ] 2>/dev/null; then
       if [ ! -f "$TOOLS_DIR/node-v22.14.0-linux-x64/bin/node" ]; then
           wget -q --timeout=180 -O "$TOOLS_DIR/node22.tar.xz" \
               https://nodejs.org/dist/v22.14.0/node-v22.14.0-linux-x64.tar.xz
           tar xf "$TOOLS_DIR/node22.tar.xz" -C "$TOOLS_DIR"
       fi
       export PATH="$TOOLS_DIR/node-v22.14.0-linux-x64/bin:$PATH"
   fi

   # 检查 Java >= 21（Gradle 要求）
   if ! command -v java &>/dev/null; then
       if [ ! -f "$TOOLS_DIR/jdk-21/bin/java" ]; then
           wget -q --timeout=180 -O "$TOOLS_DIR/jdk21.tar.gz" \
               https://corretto.aws/downloads/latest/amazon-corretto-21-x64-linux-jdk.tar.gz
           tar xf "$TOOLS_DIR/jdk21.tar.gz" -C "$TOOLS_DIR"
           mv "$TOOLS_DIR"/amazon-corretto-* "$TOOLS_DIR/jdk-21"
       fi
       export JAVA_HOME="$TOOLS_DIR/jdk-21"
       export PATH="$JAVA_HOME/bin:$PATH"
   fi

   # Android SDK 路径（持久位置，勿用 /tmp）
   if [ -f /home/chengbang/.local/android-sdk/platforms/android-35/android.jar ]; then
       echo "sdk.dir=/home/chengbang/.local/android-sdk" > android/local.properties
   fi
   ```

2. **生成 Android 图标**

   用 `icon/icon.png` 源图通过 `sharp` 生成各密度版本。

   ```sh
   node -e "
   const sharp = require('sharp');
   const path = require('path');
   const sizes = {
     'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96,
     'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192,
   };
   async function gen() {
     for (const [dir, size] of Object.entries(sizes)) {
       const d = path.join('android/app/src/main/res', dir);
       await sharp('icon/icon.png').resize(size, size).toFile(path.join(d, 'ic_launcher.png'));
       await sharp('icon/icon.png').resize(size, size).toFile(path.join(d, 'ic_launcher_round.png'));
       const fg = Math.round(size * 108 / 48);
       await sharp('icon/icon.png').resize(fg, fg).toFile(path.join(d, 'ic_launcher_foreground.png'));
     }
   }
   gen();
   "
   ```

3. **同步 web 资产到原生工程**

   ```sh
   npm run build
   npx cap sync android
   ```

4. **签名配置**（仅首次）

   检查 `android/keystore.properties` 是否存在，不存在则生成：

   ```sh
   if [ ! -f android/keystore.properties ]; then
       export JAVA_HOME="/home/chengbang/tools/jdk-21"
       "$JAVA_HOME/bin/keytool" -genkeypair \
           -alias release -keyalg RSA -keysize 2048 -validity 10000 \
           -storetype PKCS12 \
           -keystore android/debug.keystore \
           -storepass android -keypass android \
           -dname "CN=HealthManager, OU=Development, O=cb, L=Unknown, ST=Unknown, C=CN" \
           -noprompt
       cat > android/keystore.properties << 'KEOF'
   storeFile=debug.keystore
   storePassword=android
   keyAlias=release
   keyPassword=android
   KEOF
   fi
   ```

   检查 `android/app/build.gradle` 是否已有 `signingConfigs` 块，没有则添加（参照 zhouYiMaster 的写法）。

5. **构建 APK**

   ```sh
   cd android && ./gradlew assembleRelease
   ```

6. **复制到项目根目录**

   ```sh
   cp android/app/build/outputs/apk/release/app-release.apk ../healthManager-release.apk
   ```

   APK 内部资源由 AAPT2 混淆命名，用 `aapt2 dump resources` 或 `aapt list` 确认图标等资源已打包。

## 已知约束

- `android/` 目录必须存在（`npx cap add android` 生成），已在 `.gitignore` 中
- Android SDK 位于 `/home/chengbang/.local/android-sdk`
- Node 22 / JDK 21 工具链持久化在 `/home/chengbang/tools/`，**不要删除、不要放 /tmp**
- 使用 debug keystore 签名（非生产证书），配置在 `android/keystore.properties`
- Capacitor CLI v7.6.x + Core v8.3.0 版本不匹配，但不影响打包
- `scripts/release.sh` 中的 `set -euo pipefail` 可能在旧版 bash 中报错，直接改跑 `./gradlew assembleRelease`
