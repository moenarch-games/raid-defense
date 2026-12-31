# The browser game

Rules for what the player sees and touches. [The repository's instructions](../AGENTS.md) hold here too; what the simulation does is in [raid-defense-core](../crates/raid-defense-core/AGENTS.md).

## UI

- Player-facing texts live in the translation files (`gameTexts.ts`, `guideTexts.ts`, `editorTexts.ts`, `translations.ts`) in every supported language. View-model helpers return a message (key and values), never a finished sentence.
- While the player has paused the clock, the map can be inspected but commands are held back.
- The main battlefield should be the 3D game world, not explanatory dashboard cards.
- Keep economy/build/raid/progression controls and feedback close to the world state they affect.
- Bursts such as wood chips and impacts follow `TickCue`s, which only a live step hands out (`advance_tick_with_cues`). Never store cues in the state, a snapshot or a save, and never derive a burst from comparing snapshots; loading or re-rendering must not repeat one. Bursts are bounded, ignore the pointer, and are off when the player wants less motion.
- The town, what grows, and the effects are the game's own kits: recipes in `kits/` (`kits/README.md` says how to change one), finished files in `assets/kits/`. The people are shared with other games and come from a pinned release (`assets/kits/toy-people.pin.json`, which Renovate moves). `bun run assets` fetches them with `scripts/fetch-kits.sh` and copies the game's own. A look is chosen from authoritative values or the cell, never from the simulation RNG, and every kit has a plain fallback.
- The land is in `visualization/src/game/land/`. `terrain.ts` says how high it is and must stay 0 on every cell of the map; `groundPaint.ts` paints paths, trodden earth and unsecured land from one point per cell; `growth.ts` says what grows where. All of it follows from cells and snapshots, never from the simulation RNG. Every material goes through `withAir`, so that wind, clouds and night are the same everywhere.
- Lines between the cells show while a building is being placed and are almost gone otherwise.
- `quality.ts` has four levels. A computer without a graphics card starts at the lowest; `?quality=high` keeps one.
- The pictures of the menu, the scenarios and the build buttons are taken by the game itself: `bun run pictures`. `e2e/harness/showcase.html` shows a made-up settlement at any time of the day, to judge art.
- Render people, cargo, forests, storage, construction sites, and buildings from authoritative snapshots rather than maintaining browser-owned substitutes.
- Everything that lives, works, aims or burns is drawn in `visualization/src/game/world/`, imperatively and instanced, one draw call per kind: React hands it a snapshot per tick and `BattleView.frame` draws the moments between. It runs one tick behind the newest snapshot. `buildingLook.ts` maps a building to pieces and `cast.ts` a person to a figure; keep both pure. The figures' display offsets (beside a tree, their side of the road) stay below about half a cell and never reach the simulation.
- An entity that leaves the snapshot may leave a body or a ruin for some seconds. Such remains come only from two live snapshots, block nothing, and a loaded game never shows them.
- Settlers are blue, green and cream, the defence has blue roofs and shields, raiders are red and black with a red ring. Damage, missing ammunition, missing crew and full stores each have a bar or a sign that reads on a phone. New art keeps to that.
- Shadows are drawn only when something that casts one changes (`shadowMap.needsUpdate`), not every frame.
- Keep browser state interaction-focused; the Rust core remains the game-state authority.
- Building buttons arm presentation-only placement intent; they must not issue a build command against a previously selected tile. A translucent building ghost follows the current battlefield target, and the authoritative placement command is dispatched only when the player activates that target tile.
- A new game has no preselected build tile. Inspection selection and placement intent are separate presentation concepts; entering placement mode clears stale inspection selection rather than silently reusing it as the build location.
- The default route is the start menu. Menu, game, and settings screens should be URL-addressable with query state rather than hidden SPA-only state.
- Only access to scenarios carries over between runs (`scenarioProgress.ts`, in browser storage): winning an unchanged scenario opens the next one. Never carry wood, people, buildings or rules into a new game.
- `Resume` is available only when a compatible saved replay exists. `New game` must make replacing an existing save explicit rather than silently discarding it.
- Settings must remain presentation-only unless a future setting is added to the typed authoritative `GameRules` model deliberately.
- In-game wiki/help content is explanatory only. Do not encode legality or progression logic there, and do not duplicate tunable numeric rule values in static prose. Read live values from authoritative snapshots when a number is useful, or explain the mechanic without a number.
- Mobile controls must not depend on hover, tiny coordinate fields, or pixel-precise taps. Keep primary touch targets at least 44 CSS pixels tall/wide, respect safe-area insets, and keep build/raid actions reachable without covering the battlefield unnecessarily.
- The battlefield should support direct touch manipulation: tap selects or places the armed building, drag orbits, and pinch zooms. Camera gestures must not accidentally issue grid-selection or gameplay commands.
- Preserve a precise mobile fallback for choosing a neighboring grid cell so players are not forced to hit a small 3D tile accurately. That fallback may preview/place the same armed ghost, but it must remain optional rather than restoring tile-first building placement.

