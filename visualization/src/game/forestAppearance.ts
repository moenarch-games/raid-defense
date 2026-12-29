// Maps authoritative forest state to a cosmetic `raid-forest` kit stage (#37). Pure presentation:
// the stage and tile turn are derived from snapshot values only, never from the simulation RNG,
// and picking a stage cannot change stock, regrowth, routes or the forest's tile.

import { kitUrl } from "./kitUrl";

export const FOREST_STAGES = ["stocked", "thinned", "depleted", "regrowing"] as const;
export type ForestStage = (typeof FOREST_STAGES)[number];

/** Stock ratio at or above which a forest shows the full four-tree stand. */
export const FOREST_STOCKED_RATIO = 0.75;
/** Stock ratio at or above which a forest shows trees beside fresh stumps. */
export const FOREST_THINNED_RATIO = 0.4;

export function forestStage(storedWood: number, woodCapacity: number): ForestStage {
  if (woodCapacity <= 0 || storedWood <= 0) return "depleted";
  const ratio = storedWood / woodCapacity;
  if (ratio >= FOREST_STOCKED_RATIO) return "stocked";
  if (ratio >= FOREST_THINNED_RATIO) return "thinned";
  return "regrowing";
}

/** Quarter-turn variety from the persistent forest cell, so neighbouring tiles don't look stamped. */
export function forestTileTurn(cell: { x: number; z: number }): number {
  const quarter = (((cell.x * 7 + cell.z * 13) % 4) + 4) % 4;
  return quarter * (Math.PI / 2);
}

export function forestStageUrl(stage: ForestStage, base?: string): string {
  return kitUrl("raid-forest", `scenes/forest.mesh/${stage}.gltf`, base);
}
