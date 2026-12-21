// Stages asset-tooling's `raid-forest` kit (#37) into public/kits/raid-forest for the dev server,
// the e2e server and the Pages build.
//
// assets/raid-forest.pin.json pins the rolling release tar by SHA-256. The tar is downloaded once
// into .artifacts/ and any hash mismatch fails the build, so a republished release never changes
// the game silently: update the pin (and review the game-camera view) to follow a new build.
//
//   bun scripts/stage-raid-forest.ts

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

type Pin = { release: string; tarUrl: string; tarSha256: string; stages: string[] };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pin = JSON.parse(
  await readFile(path.join(root, "assets/raid-forest.pin.json"), "utf8"),
) as Pin;
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const cached = path.join(root, ".artifacts", pin.release, `${pin.tarSha256}.tar`);
const out = path.join(root, "public/kits", pin.release);
const stamp = path.join(out, ".pin-sha256");

if (existsSync(stamp) && (await readFile(stamp, "utf8")).trim() === pin.tarSha256) {
  process.exit(0);
}

if (!existsSync(cached)) {
  const response = await fetch(pin.tarUrl);
  if (!response.ok) {
    throw new Error(`${pin.release}: GET ${pin.tarUrl} returned HTTP ${response.status}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const actual = sha256(bytes);
  if (actual !== pin.tarSha256) {
    throw new Error(
      `${pin.release}: tar sha256 ${actual} does not match the pin ${pin.tarSha256}; ` +
        "the rolling release was republished, review it and update assets/raid-forest.pin.json",
    );
  }
  await mkdir(path.dirname(cached), { recursive: true });
  await writeFile(cached, bytes);
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const result = spawnSync("tar", ["-xf", cached, "-C", out], { stdio: "inherit" });
if (result.status !== 0) {
  throw new Error(`${pin.release}: tar -xf failed (exit ${result.status})`);
}
for (const stage of pin.stages) {
  if (!existsSync(path.join(out, "scenes/forest.mesh", `${stage}.gltf`))) {
    throw new Error(`${pin.release}: stage ${stage} is missing from the pinned tar`);
  }
}
await writeFile(stamp, `${pin.tarSha256}\n`);
console.log(`${pin.release} kit (${pin.tarSha256}) staged in ${path.relative(root, out)}`);
