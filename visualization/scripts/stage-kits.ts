// Stages asset-tooling's generated kits (#37) into public/kits/<release> for the dev server, the
// e2e server and the Pages build. Every assets/*.pin.json is one kit; a new kit is one more pin.
//
// A pin names a release tar by SHA-256 and the files the game uses. The tar is downloaded once
// into .artifacts/ and any hash mismatch fails the build, so a republished release never changes
// the game silently: update the pin (and review the game-camera view) to follow a new build.
//
//   bun scripts/stage-kits.ts

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

type Pin = {
  release: string;
  tarUrl: string;
  tarSha256: string;
  /** Files the game loads. They must exist, and unless `whole` is set only they are published. */
  files: string[];
  /** The listed files refer to further files in the tar, so publish all of it. */
  whole?: boolean;
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const kits = path.join(root, "public/kits");
const sha256 = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

async function download(pin: Pin) {
  const cached = path.join(root, ".artifacts", pin.release, `${pin.tarSha256}.tar`);
  if (existsSync(cached)) return cached;
  const response = await fetch(pin.tarUrl);
  if (!response.ok) {
    throw new Error(`${pin.release}: GET ${pin.tarUrl} returned HTTP ${response.status}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const actual = sha256(bytes);
  if (actual !== pin.tarSha256) {
    throw new Error(
      `${pin.release}: tar sha256 ${actual} does not match the pin ${pin.tarSha256}; ` +
        `the release was republished, review it and update assets/${pin.release}.pin.json`,
    );
  }
  await mkdir(path.dirname(cached), { recursive: true });
  await writeFile(cached, bytes);
  return cached;
}

async function stage(pinText: string) {
  const pin = JSON.parse(pinText) as Pin;
  const out = path.join(kits, pin.release);
  // The whole pin is stamped, so a changed file list is staged again like a changed tar.
  const stamp = path.join(out, ".pin-sha256");
  if (existsSync(stamp) && (await readFile(stamp, "utf8")).trim() === sha256(pinText)) return;

  const tar = await download(pin);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const members = pin.whole ? [] : pin.files;
  const result = spawnSync("tar", ["-xf", tar, "-C", out, ...members], { stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`${pin.release}: tar -xf failed (exit ${result.status})`);
  }
  const missing = pin.files.filter((file) => !existsSync(path.join(out, file)));
  if (missing.length > 0) {
    throw new Error(`${pin.release}: ${missing.join(", ")} missing from the pinned tar`);
  }
  await writeFile(stamp, `${sha256(pinText)}\n`);
  console.log(`${pin.release} kit (${pin.tarSha256}) staged in ${path.relative(root, out)}`);
}

const assets = path.join(root, "assets");
for (const name of (await readdir(assets)).filter((file) => file.endsWith(".pin.json")).sort()) {
  await stage(await readFile(path.join(assets, name), "utf8"));
}
