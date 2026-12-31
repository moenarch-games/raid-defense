// Copies the game's own kits from assets/kits of this repository (kits/README.md) into public/kits/<name>, for the
// dev server, the e2e server and the Pages build. The people are shared with other games: scripts/fetch-kits.sh
// fetches them into public/kits/toy-people, as assets/kits/toy-people.pin.json says. `bun run assets` runs both.
//
//   bun scripts/stage-kits.ts

import { cp, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const kits = path.join(root, "public/kits");
const own = path.join(root, "../assets/kits");

for (const entry of (await readdir(own, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entry.isDirectory()) continue;
  await rm(path.join(kits, entry.name), { recursive: true, force: true });
  await cp(path.join(own, entry.name), path.join(kits, entry.name), { recursive: true });
}
