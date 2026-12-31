// Build Raid Defense's settlement (kits/raid-settlement.md): its buildings, towers with the parts that aim and fire, building sites,
// damage, ruins, roads, shots and stock, from the scripted Blender recipe kits/recipes/raid_settlement.py:
//   ASSET_TOOLING_BLENDER=<blender> bun kits/raid-settlement.ts
import path from "node:path";
import { runGameKit } from "asset-tooling/game-kit.ts";
import { PIECES_BUDGET, type PiecesKit, buildPiecesKit, piecesDescriptor, piecesFile } from "./pieces-kit.ts";

export const RAID_SETTLEMENT: PiecesKit = { name: "raid-settlement", script: "raid_settlement.py", alpha: { glow: "1 - alpha of COLOR_0" } };

if (import.meta.main) {
  const { name } = RAID_SETTLEMENT;
  await runGameKit({ repository: path.join(import.meta.dirname, ".."), name, budget: PIECES_BUDGET, files: [piecesFile(name), piecesDescriptor(name)], build: (options) => buildPiecesKit(RAID_SETTLEMENT, options) });
}
