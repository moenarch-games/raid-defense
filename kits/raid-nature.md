# Raid Defense nature

What grows and lies about in Raid Defense: the kit `raid-nature`. It has the trees people fell, with stumps and saplings, the wild wood around the map, bushes, ferns, flowers, grass, reeds and boulders, in the style of the [settlement](raid-settlement.md) and painted by the same shapes.

```sh
ASSET_TOOLING_BLENDER=<blender> bun kits/raid-nature.ts
```

| File | What |
| --- | --- |
| `raid-nature.pieces.glb` | every piece as a node of its name, meshopt: what the game loads |
| `raid-nature.descriptor.json` | per piece its triangles, its bounds, `tall`, and `sways` for what the wind moves |

Metres, +Y up. The origin is on the ground where the thing stands. A full tree is 1.2 to 1.7 m high; the game draws those of a forest at two thirds of that, five to a cell.

**One material, no texture.** The colour lies in the vertices. Their alpha says how far the wind moves a point: 1 not at all, 0 fully. In the settlement's file the same alpha is a glow.

| Pieces | |
| --- | --- |
| `fir-1` to `-3`, `oak-1`, `oak-2`, `oak-gold`, `birch-1` | 430 to 900 triangles |
| `fir-far`, `oak-far` | 100 to 180 triangles, for the wood further out and for weak devices |
| `stump-1`, `stump-2`, `sapling-1`, `sapling-2`, `fallen-log` | what is left of a felled tree, and what comes after it |
| `bush-1`, `bush-2`, `fern`, `flowers-1` to `-3`, `mushrooms`, `reeds`, `pebbles` | undergrowth |
| `grass` | seven blades with one side each, in grey: the game gives them the colour of the ground |
| `rock-1` to `-3` | boulders that fill a cell |

[`raid_nature.py`](recipes/raid_nature.py) has a function per piece. Which of them stands where is the game's choice: `visualization/src/game/land/growth.ts`.

## Source

Original scripted geometry.
