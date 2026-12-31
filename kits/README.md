# The models

What Raid Defense shows from Blender is made here, and only Raid Defense uses it.

| Kit | What it is | Built by |
| --- | --- | --- |
| [`raid-settlement`](raid-settlement.md) | the town, its towers, damage and ruins, gates, roads, shots and stock | `raid-settlement.ts` |
| [`raid-nature`](raid-nature.md) | trees, stumps, undergrowth, grass and boulders | `raid-nature.ts` |
| [`raid-effects`](raid-effects.md) | flipbooks of chips, sawdust and impacts | `raid-effects.ts` |

The recipes are in `recipes/`, the finished models in `../assets/kits/<name>`. Nobody needs Blender to build or play the game.

## Changing a model

[asset-tooling](https://github.com/moritzbrantner/asset-tooling) is the tool: a checkout beside this repository, with `bun install` done, Blender (`mise run setup:blender` there) and KTX-Software's `ktx`.

```sh
ASSET_TOOLING_BLENDER=<blender> bun kits/raid-settlement.ts
```

That builds in `target/kits/raid-settlement`, checks what the kit may cost, and writes `assets/kits/raid-settlement`. Commit the recipe and the models together. Files there are named by their contents, so a changed piece adds only itself. Do not commit pictures of the models.

`ASSET_TOOLING_BLENDER=<blender> bun test --timeout 120000 kits/test/<name>.test.ts` builds a kit and checks it. CI does not run it.

`raid-effects` needs no Blender. The game loads single files of every kit, so `assets/kits` holds those and not the whole bundle. `bun run assets` in `visualization/` copies the kits to where the page loads them.

`raid-settlement` and `raid-nature` are built alike: `pieces-kit.ts` runs a recipe that lays pieces with `recipes/raid_shapes.py`. The next kit of this kind is a recipe and one call.

The people are not here: other games use them too (`assets/kits/toy-people.pin.json`, fetched by `scripts/fetch-kits.sh`).

The pictures of the interface show these models. After a change take them again with `bun run pictures` in `visualization/`.
