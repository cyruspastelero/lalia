"use strict";
// Runs after electron-builder copies the app and before it signs it. Electron's template
// Info.plist asks for the camera, Bluetooth and screen audio and relaxes App Transport
// Security; Lalia needs none of that, so those keys go before the signature seals the file.
const { execFileSync } = require("node:child_process");
const path = require("node:path");

const UNUSED_KEYS = [
  "NSAppTransportSecurity",
  "NSAudioCaptureUsageDescription",
  "NSBluetoothAlwaysUsageDescription",
  "NSBluetoothPeripheralUsageDescription",
  "NSCameraUsageDescription",
];

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;
  const plist = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, "Contents", "Info.plist");
  for (const key of UNUSED_KEYS) {
    try {
      execFileSync("plutil", ["-remove", key, plist], { stdio: "ignore" });
    } catch {
      // the key wasn't there
    }
  }
};
