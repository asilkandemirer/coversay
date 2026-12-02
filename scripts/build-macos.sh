#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('./package.json').version")
output="${COVERSAY_BUILD_DIR:-$PWD/dist}"
cache="${COVERSAY_BUILD_CACHE:-$HOME/Library/Caches/CoverSayBuild}"
mkdir -p "$output" "$cache"
node_version="${NODE_VERSION:-$(cat macos/runtime-version.txt)}"
if [[ ! "$node_version" =~ ^v24\.[0-9]+\.[0-9]+$ ]]; then echo 'Unsupported Node runtime version.' >&2; exit 1; fi
curl -fsSL "https://nodejs.org/dist/$node_version/SHASUMS256.txt" -o "$cache/$node_version-SHASUMS256.txt"
app="$cache/build/CoverSay.app"
mkdir -p "$cache/build"
if [[ -d "$app" ]]; then mv "$app" "$cache/build/CoverSay-previous-$(date +%s).app"; fi
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/runtime" "$app/Contents/Resources/app"
for architecture in arm64 x64; do
  archive="node-$node_version-darwin-$architecture.tar.gz"
  if [[ ! -f "$cache/$archive" ]]; then curl -fL "https://nodejs.org/dist/$node_version/$archive" -o "$cache/$archive"; fi
  expected=$(awk -v file="$archive" '$2==file {print $1}' "$cache/$node_version-SHASUMS256.txt")
  actual=$(shasum -a 256 "$cache/$archive" | awk '{print $1}')
  [[ -n "$expected" && "$expected" == "$actual" ]] || { echo 'Runtime checksum mismatch.' >&2; exit 1; }
  tar -xzf "$cache/$archive" -C "$cache"
  cp "$cache/node-$node_version-darwin-$architecture/bin/node" "$app/Contents/Resources/runtime/node-$architecture"
done
cp "$cache/node-$node_version-darwin-arm64/LICENSE" "$app/Contents/Resources/Node-LICENSE.txt"
sdk=$(xcrun --sdk macosx --show-sdk-path)
for architecture in arm64 x86_64; do
  xcrun swiftc -O -sdk "$sdk" -target "$architecture-apple-macos13.5" -framework AppKit -framework WebKit macos/CoverSay.swift -o "$cache/CoverSay-$architecture"
done
lipo -create "$cache/CoverSay-arm64" "$cache/CoverSay-x86_64" -output "$app/Contents/MacOS/CoverSay"
# Bundle public source only. User databases, keys, images, history and repository internals are excluded.
rsync -a --include='/*.js' --include='/package.json' --include='/public/***' --include='/data/***' --include='/LICENSE' --exclude='*' ./ "$app/Contents/Resources/app/"
commit=$(git rev-parse --short=8 HEAD)
node - "$app/Contents/Resources/app/build-info.json" "$commit" "$version" <<'JS'
require('fs').writeFileSync(process.argv[2],JSON.stringify({commit:process.argv[3],version:process.argv[4],desktop:true},null,2));
JS
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>CFBundleName</key><string>CoverSay</string><key>CFBundleDisplayName</key><string>CoverSay</string><key>CFBundleIdentifier</key><string>io.coversay.desktop</string><key>CFBundleExecutable</key><string>CoverSay</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>$version</string><key>CFBundleVersion</key><string>$version</string><key>LSMinimumSystemVersion</key><string>13.5</string><key>NSHighResolutionCapable</key><true/><key>NSMicrophoneUsageDescription</key><string>Sesini yalnızca mikrofon düğmesine bastığında yazıya çevirmek için kullanır.</string><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict><key>NSPrincipalClass</key><string>NSApplication</string></dict></plist>
PLIST
xattr -dr com.apple.FinderInfo "$app" 2>/dev/null || true
xattr -dr com.apple.ResourceFork "$app" 2>/dev/null || true
xcrun swift macos/Icon.swift "$cache/CoverSay.iconset"
iconutil -c icns "$cache/CoverSay.iconset" -o "$app/Contents/Resources/CoverSay.icns"
/usr/libexec/PlistBuddy -c "Add :CFBundleIconFile string CoverSay" "$app/Contents/Info.plist"
codesign --force --sign - "$app/Contents/MacOS/CoverSay"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
# A real Developer ID and notarization are separate distribution steps, never simulated here.
stage="$cache/dmg-stage"
mkdir -p "$stage"
if [[ -d "$stage/CoverSay.app" ]]; then mv "$stage/CoverSay.app" "$cache/build/dmg-previous-$(date +%s).app"; fi
ditto "$app" "$stage/CoverSay.app"
ln -sfn /Applications "$stage/Applications"
hdiutil create -volname CoverSay -srcfolder "$stage" -ov -format UDZO "$output/CoverSay-$version-universal.dmg"
ditto -c -k --sequesterRsrc --keepParent "$app" "$output/CoverSay-$version-universal.zip"
echo "$app"
echo "$output/CoverSay-$version-universal.dmg"
