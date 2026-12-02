#!/usr/bin/env node
// Compiles the Swift helpers in native/ into build/bin/, skipping any that are up to date.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "build", "bin");
const arch = process.env.TARGET_ARCH || process.arch;
const target = { arm64: "arm64-apple-macos13.0", x64: "x86_64-apple-macos13.0" }[arch];
if (process.platform !== "darwin") throw new Error("Lalia's native helpers build only on macOS");
if (!target) throw new Error(`Unsupported architecture: ${arch}`);

const sdkPath = execFileSync("xcrun", ["--show-sdk-path"], { encoding: "utf8" }).trim();
const hasAppleIntelligenceSdk = existsSync(join(sdkPath, "System/Library/Frameworks/FoundationModels.framework"));

const helpers = [
  { source: "globe-listener.swift", binary: "lalia-keys" },
  { source: "fast-paste.swift", binary: "lalia-paste" },
];
// Apple's on-device models need the macOS 26 SDK. Without it Lalia simply doesn't offer them.
if (hasAppleIntelligenceSdk) {
  helpers.push({ source: "apple-ai.swift", binary: "lalia-apple", flags: ["-parse-as-library"], target: target.replace(/13\.0$/, "26.0") });
} else {
  console.log(`[native] skipping lalia-apple: ${sdkPath} has no FoundationModels (needs the macOS 26 SDK)`);
  rmSync(join(outDir, "lalia-apple"), { force: true });
}

mkdirSync(outDir, { recursive: true });
for (const { source, binary, flags = [], target: helperTarget = target } of helpers) {
  const sourcePath = join(root, "native", source);
  const binaryPath = join(outDir, binary);
  const stampPath = join(outDir, `.${binary}.hash`);
  const hash = createHash("sha256").update(readFileSync(sourcePath)).update(helperTarget).digest("hex");
  if (existsSync(binaryPath) && existsSync(stampPath) && readFileSync(stampPath, "utf8") === hash) {
    console.log(`[native] ${binary} is up to date`);
    continue;
  }
  execFileSync("swiftc", ["-O", "-target", helperTarget, ...flags, sourcePath, "-o", binaryPath,
    "-module-cache-path", join(outDir, ".swift-module-cache")], { stdio: "inherit" });
  writeFileSync(stampPath, hash);
  console.log(`[native] built ${binary}`);
}
