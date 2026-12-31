# Raid Defense settlement

A crooked frontier town of timber, field stone and shingle on 1 m cells for Raid Defense: the kit `raid-settlement`. It has every building of the game with three levels of its towers, the parts that aim and fire, building sites, damage and ruins, gates that open, the raiders' gates, the stones of the roads, shots and stock. It goes with the [toy people](https://github.com/moenarch-games/kit-characters/blob/main/kits/toy-people.md) and [what grows around it](raid-nature.md).



```sh
ASSET_TOOLING_BLENDER=<blender> bun kits/raid-settlement.ts
```

The build takes some minutes, because it works out the shade of every point, and needs no network, no LFS payloads and no KTX tool.

## What is in the release

| File | What |
| --- | --- |
| `raid-settlement.pieces.glb` | every piece as a node of its name, meshopt: what a browser game loads |
| `raid-settlement.descriptor.json` | per piece its triangles, its bounds and the numbers below |
| `raid-settlement.tar` | the same as a `gltf-resources-v1` bundle, uncompressed ([asset bundles](https://github.com/moritzbrantner/asset-tooling/blob/main/docs/asset-bundles.md)) |

Metres, +Y up, fronts look along +Z. The origin is the middle of the cell on the ground, or, for a part that moves, where it turns. The Town Hall covers 3 × 3 cells, everything else one.

**One material, no texture.** The colour is painted into the vertices: every shingle and stone has its own, edges are worn light, creases are deep, feet are earthy, and moss grows where rain stays. The alpha of the vertex colour says how much a spot glows: 1 is not at all, 0 fully. A game that multiplies `1 - alpha` with its night gets windows, embers and flames that light up; others draw the material opaque and ignore it.

## Pieces

| Pieces | Numbers in the descriptor |
| --- | --- |
| `town-hall`, `sawmill`, `storage`, `house`, `house-thatch`, `house-tall`, `workshop`, `outpost`, `gate`, each with `-hurt`; `town-hall-ruin` | `bars` (height for a health bar), `slots` (places for stock, in the order to fill them), `flag`, `smoke`, `lamps`, `fire`, `blade`, `bed`, `wheel`, `hinges` |
| `arrow-1` to `-3`, `cannon-…`, `precision-…`, `siege-…`, each with `-hurt` | `head` (where the turret stands), `crew` (siege) |
| `arrow-head`, `arrow-bow`; `cannon-head`, `cannon-barrel`; `precision-head`, `precision-bow`, `precision-arm`, `precision-bolt`, `string`; `siege-head`, `siege-arm` | `tilt` (where the upper part tilts on the head), `muzzle`, `arm`, `bolt`, `tip`, `cup` |
| `saw-blade`, `saw-log`, `grindstone`, `gate-leaf`, `flag`, `raid-flag`, `flame`, `smoke` | |
| `site`, `scaffold`, `frame-timber`, `frame-stone`, `outpost-walls`, `ruin-timber`, `ruin-stone` | `slots` (site) |
| `road-single`, `-end`, `-straight`, `-bend`, `-tee`, `-cross` | `opens` (the sides it goes on to: n is -z, e is +x) |
| `log`, `bundle`, `ammunition`, `loot`; `load` and `ammunition-load` for a person's arms | |
| `shot-arrow`, `shot-bolt`, `shot-ball`, `shot-boulder`; `raid-gate`; `campfire` | `fires` (raid-gate) |

**Far away.** Every building also has a `-far` copy: the same shape and colours from fewer, larger parts, with a quarter of the triangles.

**Roads** are only stones. The path between them is painted into the game's ground, so that it winds.

**A turret.** Put `<tower>-head` at the tower's `head` and turn it about Y. Put the upper part at the head's `tilt` and turn it about X. The ballista has one `precision-arm`: turn it half round about Z for the left side, and stretch `string` (1 m along +Z) from each arm's `tip` to the bolt.

**Building.** `site` with a few `log`s, then a frame in a `scaffold`, then the finished piece in the `scaffold`.

**Blue and gold is the settlement, red and black the raiders.** Roofs of shingle are the economy, stone and blue shields the defence.

## Costs

A tower has 2,700 to 8,400 triangles, a house 7,000 to 8,500, the Town Hall 31,000, a road tile 600; a `-far` copy has a quarter of that. With instancing it is one draw call per kind of piece.

## Editing

[`raid_settlement.py`](recipes/raid_settlement.py) has a function per piece, [`raid_shapes.py`](recipes/raid_shapes.py) what they are built of: beams, logs, boards, roofs, masonry, foliage, flags. [`pieces-kit.ts`](pieces-kit.ts) turns a recipe into a kit; the nature kit uses both as well.

Every call lays one *part*. `hurt` makes the damaged variant from the same function: three burnt wounds, loose parts gone or hanging round them, soot on the rest. `loose=False` keeps a part in place.

To look at pieces in the game's own light, open `/e2e/harness/showcase.html` on the dev server of `visualization/`.

## Source

Original scripted geometry. Kenney's Castle Kit, Fantasy Town Kit and Retro Fantasy Kit and Quaternius' Medieval Village MegaKit (all CC0) were looked at first: their castles are stone, their siege engines stand on wheels as wide as a cell, their parts do not turn where a turret has to, and none has levels, building sites or damage in one style.
