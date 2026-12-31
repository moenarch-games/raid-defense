// Build what grows around Raid Defense's settlement (kits/raid-nature.md): trees and their stumps, undergrowth, flowers and boulders,
// from the scripted Blender recipe kits/recipes/raid_nature.py:
//   ASSET_TOOLING_BLENDER=<blender> bun kits/raid-nature.ts
import path from "node:path";
import { runGameKit } from "asset-tooling/game-kit.ts";
import { PIECES_BUDGET, type PiecesKit, buildPiecesKit, piecesDescriptor, piecesFile } from "./pieces-kit.ts";

export const RAID_NATURE: PiecesKit = { name: "raid-nature", script: "raid_nature.py", alpha: { sway: "1 - alpha of COLOR_0" } };

if (import.meta.main) {
  const { name } = RAID_NATURE;
  await runGameKit({ repository: path.join(import.meta.dirname, ".."), name, budget: PIECES_BUDGET, files: [piecesFile(name), piecesDescriptor(name)], build: (options) => buildPiecesKit(RAID_NATURE, options) });
}
