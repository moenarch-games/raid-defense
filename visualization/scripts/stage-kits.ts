// Stages the kits into public/kits/<name> for the dev server, the e2e server and the Pages build. The
// game's own are copied from assets/kits of this repository (kits/README.md). The ones it shares with
// other games are releases of asset-tooling or moenarch-games/kit-* (#37): every assets/*.pin.json is one, a new one is one more pin.
//
// A pin names what the game uses of a release by SHA-256: either its tar and the files in it, or,
// for a kit whose files stand beside the tar, the version's list of checksums (`SHA256SUMS`) and
// the files on it. Everything is downloaded once into .artifacts/ and any hash mismatch fails the
// build, so a republished release never changes the game silently: update the pin (and review the
// game-camera view) to follow a new build.
//
//   bun scripts/stage-kits.ts

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

type TarPin = {
  release: string;
  tarUrl: string;
  tarSha256: string;
  /** Files the game loads. They must exist, and unless `whole` is set only they are published. */
  files: string[];
  /** The listed files refer to further files in the tar, so publish all of it. */
  whole?: boolean;
};
type FilesPin = {
  release: string;
  /** The `SHA256SUMS` of a version. The files lie beside it. */
  filesUrl: string;
  filesSha256: string;
  files: string[];
};
type Pin = TarPin | FilesPin;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const kits = path.join(root, "public/kits");
const own = path.join(root, "../assets/kits");
const sha256 = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

/** Fetches a file once and returns where it lies. Its name in the cache is its checksum. */
async function download(release: string, url: string, expected: string, suffix = "") {
  const cached = path.join(root, ".artifacts", release, `${expected}${suffix}`);
  if (existsSync(cached)) return cached;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${release}: GET ${url} returned HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const actual = sha256(bytes);
  if (actual !== expected) {
    throw new Error(
      `${release}: ${url} has sha256 ${actual}, not ${expected} as pinned; ` +
        `the release was republished, review it and update assets/${release}.pin.json`,
    );
  }
  await mkdir(path.dirname(cached), { recursive: true });
  await writeFile(cached, bytes);
  return cached;
}

async function unpack(pin: TarPin, out: string) {
  const tar = await download(pin.release, pin.tarUrl, pin.tarSha256, ".tar");
  const members = pin.whole ? [] : pin.files;
  const result = spawnSync("tar", ["-xf", tar, "-C", out, ...members], { stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`${pin.release}: tar -xf failed (exit ${result.status})`);
  }
}

async function collect(pin: FilesPin, out: string) {
  const list = await readFile(await download(pin.release, pin.filesUrl, pin.filesSha256), "utf8");
  const checksums = new Map(
    list
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [sum, name] = line.split(/\s+\*?/);
        return [name, sum] as const;
      }),
  );
  await Promise.all(
    pin.files.map(async (file) => {
      const expected = checksums.get(file);
      if (!expected) throw new Error(`${pin.release}: ${file} is not on the pinned list`);
      const cached = await download(pin.release, new URL(file, pin.filesUrl).href, expected);
      await writeFile(path.join(out, file), await readFile(cached));
    }),
  );
}

async function stage(pinText: string) {
  const pin = JSON.parse(pinText) as Pin;
  const out = path.join(kits, pin.release);
  // The whole pin is stamped, so a changed file list is staged again like a changed release.
  const stamp = path.join(out, ".pin-sha256");
  if (existsSync(stamp) && (await readFile(stamp, "utf8")).trim() === sha256(pinText)) return;

  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await ("tarUrl" in pin ? unpack(pin, out) : collect(pin, out));
  const missing = pin.files.filter((file) => !existsSync(path.join(out, file)));
  if (missing.length > 0) {
    throw new Error(`${pin.release}: ${missing.join(", ")} missing from the pinned release`);
  }
  await writeFile(stamp, `${sha256(pinText)}\n`);
  console.log(`${pin.release} kit staged in ${path.relative(root, out)}`);
}

for (const name of (await readdir(own)).sort()) {
  await rm(path.join(kits, name), { recursive: true, force: true });
  await cp(path.join(own, name), path.join(kits, name), { recursive: true });
}

const assets = path.join(root, "assets");
for (const name of (await readdir(assets)).filter((file) => file.endsWith(".pin.json")).sort()) {
  await stage(await readFile(path.join(assets, name), "utf8"));
}
