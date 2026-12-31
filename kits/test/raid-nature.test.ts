// What grows around Raid Defense's settlement (kits/raid-nature.md): one run lays every plant and stone on one untextured material.
// Each stands on the ground, and only what grows moves in the wind. The build skips unless ASSET_TOOLING_BLENDER names a Blender.
import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { kitBudget, kitBudgetViolations, kitCost } from "asset-tooling/game-kit.ts";
import { PIECES_BUDGET, buildPiecesKit } from "../pieces-kit.ts";
import { RAID_NATURE } from "../raid-nature.ts";

test("the recipe grows plants that stand on the ground and stones that lie still", {
  skip: process.env.ASSET_TOOLING_BLENDER ? false : "set ASSET_TOOLING_BLENDER to a Blender (snap Blender: TMPDIR under $HOME)", timeout: 600_000,
}, async () => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), "raid-nature-"));
  try {
    const built = await buildPiecesKit(RAID_NATURE, { outDir });
    const cost = await kitCost(built.bundleDir);
    assert.deepEqual(cost.materials, ["raid-nature"]);
    assert.deepEqual(kitBudgetViolations(cost, kitBudget(PIECES_BUDGET)), []);
    const { pieces } = built.descriptor;
    for (const [name, { bounds, triangles, sways }] of Object.entries(pieces)) {
      assert.ok(bounds.min[1]! > -0.25 && bounds.min[1]! < 0.06, `${name} stands on the ground`);
      assert.ok(triangles <= 1_000, `${name} has ${triangles} triangles`);
      const still = /^(rock|stump|pebbles|mushrooms|fallen)/.test(name);
      assert.equal(sways === true, !still, `${name} ${still ? "lies still" : "moves in the wind"}`);
    }
    for (const name of ["fir-far", "oak-far"]) assert.ok(pieces[name]!.triangles < 200, `${name} is cheap`);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});
