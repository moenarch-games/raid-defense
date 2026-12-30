import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import {
  FOREST_STAGES,
  forestStage,
  forestStageUrl,
  forestTileTurn,
} from "../src/game/forestAppearance";

describe("raid-forest stage mapping", () => {
  test("maps authoritative stock to the four kit stages", () => {
    expect(forestStage(20, 20)).toBe("stocked");
    expect(forestStage(15, 20)).toBe("stocked");
    expect(forestStage(14, 20)).toBe("thinned");
    expect(forestStage(8, 20)).toBe("thinned");
    expect(forestStage(7, 20)).toBe("regrowing");
    expect(forestStage(1, 20)).toBe("regrowing");
    expect(forestStage(0, 20)).toBe("depleted");
    expect(forestStage(5, 0)).toBe("depleted");
  });

  test("the kit provides every stage the game can pick", () => {
    const scenes = new URL("../../assets/kits/raid-forest/scenes/forest.mesh/", import.meta.url);
    expect(FOREST_STAGES.filter((stage) => !existsSync(new URL(`${stage}.gltf`, scenes)))).toEqual([]);
  });

  test("tile turn is a stable quarter turn of the cell", () => {
    for (let x = 0; x < 6; x += 1) {
      for (let z = 0; z < 6; z += 1) {
        const turn = forestTileTurn({ x, z });
        expect(forestTileTurn({ x, z })).toBe(turn);
        expect(Number.isInteger(turn / (Math.PI / 2))).toBe(true);
        expect(turn).toBeGreaterThanOrEqual(0);
        expect(turn).toBeLessThan(2 * Math.PI);
      }
    }
  });

  test("stage URLs respect the deploy base", () => {
    expect(forestStageUrl("thinned", "/raid-defense/")).toBe(
      "/raid-defense/kits/raid-forest/scenes/forest.mesh/thinned.gltf",
    );
  });
});
