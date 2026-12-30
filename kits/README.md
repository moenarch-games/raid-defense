# The models

What Raid Defense shows from Blender is made here, and only Raid Defense uses it.

| Kit | What it is | Built by |
| --- | --- | --- |
| [`raid-settlement`](raid-settlement.md) | the town, its towers, damage and ruins, gates, roads, shots and stock | `raid-settlement.ts` |
| [`raid-forest`](raid-forest.md) | a forest cell in four stages | `raid-forest.ts` |
| [`raid-effects`](raid-effects.md) | flipbooks of chips, sawdust and impacts | `raid-effects.ts` |

The recipes are in `recipes/`, the finished models in `../assets/kits/<name>`. Nobody needs Blender to build or play the game.

## Changing a model

[asset-tooling](https://github.com/moritzbrantner/asset-tooling) is the tool: a checkout beside this repository, with `bun install` done, Blender (`mise run setup:blender` there) and KTX-Software's `ktx`.

```sh
ASSET_TOOLING_BLENDER=<blender> bun kits/raid-settlement.ts
```

That builds in `target/kits/raid-settlement`, checks what the kit may cost, and writes `assets/kits/raid-settlement`. Commit the recipe and the models together. Files there are named by their contents, so a changed piece adds only itself. Do not commit pictures of the models.

`ASSET_TOOLING_BLENDER=<blender> bun test --timeout 120000 kits/test/<name>.test.ts` builds a kit and checks it. CI does not run it.

`raid-effects` needs no Blender. The game loads single files of it and of `raid-settlement`, so `assets/kits` holds those and not the whole bundle. `bun run assets` in `visualization/` copies the kits to where the page loads them.

`raid_settlement_shapes.py` and `zoo_scenery.py` are copies of recipes that other kits use as well. The people, the rocks and the ground's relief are not here: other games use them too (`visualization/assets/*.pin.json`).
