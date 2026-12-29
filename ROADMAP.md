# Raid Defense roadmap

The roadmap is vertical: every milestone should leave GitHub Pages more playable while preserving deterministic Rust/ECS authority.

## A. Grid-maul foundation

- [x] Replace the earlier province/turn prototype with a real-time grid tower-defense model.
- [x] Keep gameplay on an integer 2D grid while exposing 3D-ready transforms.
- [x] Put authoritative entity/component state directly in `raid-defense-core`.
- [x] Use reusable `rust-kernels` sparse collection primitives rather than depending on `ecs-lab` as a game framework.
- [x] Add a central 3×3 town and four protected edge spawn gates.
- [x] Expand the opening map to a 21×21 build grid.
- [x] Add deterministic tower placement, occupancy, resource cost, and transactional rejection.
- [x] Allow maul-style path shaping while rejecting placements that seal a route.
- [x] Add fixed-point raider movement from all four edges toward the settlement.
- [x] Add tower targeting, damage, health, kills, and town damage.
- [x] Render the playable grid, town, towers, resources, and raiders in 3D through React Three Fiber.
- [x] Cover the real WASM/3D client with browser acceptance.

## B. Economy and physical logistics

- [x] Seed renewable forest resource tiles deterministically with blue-noise-like spacing while preserving required routes.
- [x] Treat forests as renewable patches: a fully depleted patch waits through its configured recovery duration, then returns at full per-tile capacity.
- [x] Distribute forestry workers across reachable stocked forest patches before stacking additional workers onto already-reserved patches.
- [x] Keep sawmills free of a fixed harvest radius: workers may gather from any reachable stocked patch when a reachable sawmill can accept the batch.
- [x] Keep sawmill output in a bounded local buffer until a person carries it into settlement storage.
- [x] Add storage houses as distributed wood stores.
- [x] Make raiders target the nearest reachable storage that contains wood and retarget when it is emptied.
- [x] Make tower placement create a construction site; workers must fetch wood from the nearest stocked storage and deliver it before the tower activates.
- [ ] Add explicit worker assignment/priorities once multiple simultaneous construction and economy jobs need player control.
- [ ] Tune forest recovery and worker distribution from simulator evidence if renewable supply erases too much map/economy pressure.
- [ ] Add further resources only after wood logistics remain legible at larger settlement scale.

## C. Tower-defense combat depth

- [x] Add tower archetypes with distinct range, fire rate, damage, and cost.
- [x] Add deterministic tower upgrades.
- [ ] Add tower selling.
- [x] Add projectile entities for attacks that should travel rather than resolve instantly.
- [ ] Add splash, slow, armor, resistances, and status-effect components/systems.
- [ ] Add clear range/path/build previews without moving legality into the browser.

## D. Waves and raiders

- [x] Add timed spawn schedules rather than one simultaneous raider per edge.
- [ ] Add larger waves and deterministic composition recipes.
- [ ] Add fast, tank, swarm, ranged, boss, and eventually flying raider archetypes.
- [ ] Add explicit wave completion, preparation windows, and escalating rewards.
- [x] Add resource-seeking raider behavior without turning pathfinding into browser state.
- [ ] Add attack behavior for non-storage buildings when tactical destruction becomes useful.

## E. ECS scale and performance

- [ ] Add projectile/effect pools as entity populations grow.
- [x] Measure targeting, logistics, and movement system costs with representative large waves and worker populations. Deterministic work counters and scaling contracts cover navigation, targeting and policy validation (#38). A per-tick logistics candidate index bounds idle-worker searches by assignments, and the stable counters are declared as coding-tooling growth and budget operations with a `performance:work` collector (#42). Construction haulers re-check their source against a retained per-site storage ranking, declared constant in the storage count (#44).
- [x] Introduce spatial-query acceleration only when measurements justify it: tower targeting uses a per-tick raider cell index and navigation fields are retained per goal set (#38).
- [ ] Keep deterministic replay/checksum coverage across component lifecycle and system ordering.
- [ ] Use ECS Lab to compare storage/system strategies, then promote only reusable low-level primitives through `rust-kernels`.

## F. 3D presentation

- [x] Replace primitive meshes with reproducible tower, town, raider, projectile, worker, storage, forest, and terrain assets.
- [x] Add animation driven from authoritative events/state.
- [x] Show forestry work and impacts as bounded bursts, from cues that only live steps hand out (#37).
- [ ] Reuse pinned `3d-lab` procedural skeletal animation for surface alignment and bounded motion warping if uneven terrain ever needs it. Feet are planted already: the `toy-people` clips advance with the ground while a foot stands.
- [ ] Source physical contact point/normal evidence from `physics-engine` where terrain or obstacle presentation needs it; pose correction must not alter authoritative grid movement, combat, logistics, economy, or replay truth.
- [ ] Add camera presets and mobile-friendly interaction without coupling camera state to simulation.
- [x] Add terrain dressing outside the build plane while keeping the gameplay grid legible.
- [x] Preserve a performant fallback path for browsers/devices that cannot run the richest rendering path: the picture gets fewer pixels and simpler figures when frames take too long, and plain blocks stand in while kits load.

## G. Game progression

- [ ] Add build menus and tower tech trees.
- [x] Win a scenario with its last raid, go on with endless raids, and open the next scenario.
- [x] Give scenarios optional goals and authored maps with their own gates and rocks.
- [x] Add deterministic scenarios with different rosters, raids, gates and frontier land.
- [ ] Add score/replay persistence only after the combat loop is strong.
- [ ] Add multiplayer/co-op authority boundaries only after deterministic local simulation is mature.

## H. Repository hardening

- [ ] Generate browser contract types from Rust instead of maintaining handwritten DTO types.
- [ ] Keep dependency revisions immutable and update them through validated PRs.
- [ ] Continue fast → integration → workflow → e2e promotion and Pages acceptance.
- [ ] Add convergence checks as the new ECS/game boundaries stabilize.
