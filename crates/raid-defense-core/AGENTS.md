# The simulation

Rules for `raid-defense-core`, and for the scenarios and adapters that depend on it. [The repository's instructions](../../AGENTS.md) hold here too.

## Game-rules architecture

- `crates/raid-defense-core/src/rules.rs` defines the typed, authoritative `GameRules` schema, validation, rule queries, and deterministic rules fingerprint. It must not become a second simulation implementation.
- `crates/raid-defense-core/src/default_rules.rs` is the single source of ordinary standard-profile balance values: costs, health, production, population/logistics capacity, tower level stats, raid scaling, unlock thresholds, and day/night cadence.
- Authored scenarios are JSON files in `visualization/src/scenarios/`. The WASM crate's tests check that the first one equals the standard rules, that every file starts a game, and that a simple scripted player can win it (`playthrough.rs`). A scenario built around a special tower also has to show that the tower pays off there.
- A scenario file also sets the map (`map`: gates and rocks) and up to three optional goals (`objectives`). The seed varies only what is left open, such as forests. The scripted player must reach every goal of every file at least once.
- Holding off the last raid wins the scenario (`is_won`), whatever the optional goals say, and nothing later takes that back. Goals settle at that moment. Endless raids start only when the player asks for them (`ContinueEndless`); their growth is `EndlessRules`.
- Every `GameState` owns one immutable `GameRules` value. Simulation systems must read gameplay tuning from `self.rules`; do not introduce new balance literals, duplicated lookup tables, or progression formulas inside systems.
- `GameState::new` uses `STANDARD_RULES`. Use validated custom rules when testing or intentionally creating another balance profile.
- Rules are part of deterministic identity. If a rule can affect authoritative outcomes, it must be represented in `GameRules` and in its fingerprint/checksum binding.
- WASM/browser snapshots expose values from the active state's rules. Do not duplicate default costs or unlock thresholds in adapters or presentation code.
- Keep structural engine invariants separate from balance rules. Grid dimensions, fixed-point cell representation, stable iteration/tie-breaking, pathfinding neighbor order, and serialization authority are deterministic engine contracts rather than ordinary tuning knobs.
- Prefer adding a typed rule field over adding a new global constant when designers may plausibly tune the value later. Add a new structural engine constant only when changing it would alter representation/topology rather than balance.
- Rule profiles must validate fail-closed before a configurable game starts. Do not silently clamp malformed profiles into a different game.

## Economy and logistics invariants

- The Town Hall and Storage Houses are authoritative settlement storage nodes. `GameState::wood()` and capacity represent the aggregate authoritative settlement inventory; do not add browser/global shadow resource counters.
- Settlement spending must operate on authoritative stored wood in a deterministic order. Tower upgrades and ordinary building purchases consume settlement storage through Rust commands.
- Forest entities are persistent renewable resource nodes. Their stock regrows deterministically up to the configured per-tile capacity; depletion must not despawn or relocate the seeded forest tile.
- Sawmills do **not** harvest or create wood autonomously. Their configured throughput describes worker forestry batch size/work duration and their bounded local storage.
- Sawmills have no fixed forest harvest radius. Idle people may be assigned to a reachable stocked Forest only when a reachable Sawmill can accept the resulting batch. The person travels to the Forest, completes the authoritative forestry work interval, removes real Forest stock, and physically carries that raw wood to a Sawmill.
- People are real ECS entities with bounded cargo. After raw wood reaches local Sawmill storage, people physically carry it from Sawmills into reachable settlement storage before that wood becomes spendable.
- Tower placement creates an inactive construction site. Workers withdraw material from stocked settlement storage, haul it to the site, and only the Rust core activates the tower after the full build requirement has been delivered. When every settlement store is full, a person holding wood takes it straight to an unfinished tower, so full storage never stops construction.
- Forest regrowth, forest selection, storage selection, worker assignment, pathfinding, forestry work, pickup, delivery, construction completion, and resource depletion are authoritative Rust/ECS behavior. Presentation may visualize them but must not predict or complete them independently.
- Combat kills do not create wood. Worker forestry plus logistics remain the economic authority. A killed raider only drops the settlement wood it was carrying.
- Raiders target the nearest reachable settlement storage that currently contains wood. They may retarget as storage changes; the Town Hall remains the fallback target, and Town Hall damage occurs only through authoritative raid resolution. A raider fills its bags from one store after another, then runs for the nearest gate. Its loot is lost only once it leaves the map; killed on the way, it drops the wood where it died, and workers bring it back as an ordinary day job when a store has room. Every step conserves wood exactly.
- Raider archetypes have an armor class, and each tower type states in `GameRules` how much of its damage takes effect against each class. Counter relationships belong there, not in combat code or presentation.
- Economic buildings participate in grid occupancy and path shaping just like defensive buildings.
- A raider damages a Storage House while looting it (`raids.loot_damage_percent`); the Town Hall only suffers from raiders who find nothing to steal. A building at zero health is removed, and its stored wood stays on the ground as loot.
- Damaged surviving buildings are repaired by workers who carry real wood and spend work time on each one (`RepairRules`). There is no passive healing, and a destroyed building is never repaired. The player sets the order per building with `SetRepairPriority`.
- Idle people choose work in one place: the job board in `state_jobs.rs`, in `JOB_ORDER`. A new kind of work posts its open amount there and reports its claim; it does not get its own scheduler. Among equally busy forests, a worker takes the one with the shortest whole trip, including the way to a sawmill.
- Ammunition is real cargo. Workers bring wood to a Workshop, turn it into ammunition there, and carry it to the magazine of one tower at a time; each shot uses one. There is no shared pool, and towers with `ammunition_capacity` 0 need none. Every step conserves ammunition exactly.
- A duty (`Person::duty`) takes an existing worker out of the ordinary economy until the player ends it. Crew members walk to their tower, stay inside day and night, and count only once they are there; a tower with `crew` above 0 does not fire without all of them. There is no separate soldier population.
- The scenario roster (`GameRules::roster`) decides what can be built. The core rejects everything else; the browser only hides it.
- Building placement must preserve required raider routes and worker access to active logistics/construction tasks.
- Extend generic storage/production/logistics components when adding resources or producers rather than introducing unrelated special-case counters.

## Population and progression invariants

- The Town Hall provides the initial population capacity and initial people according to the active rules profile.
- Population capacity comes from authoritative `Housing` components.
- House availability is based on **completed** waves through the active rules profile; merely starting a threshold wave must not unlock it early.
- Building a House increases population capacity and introduces its configured people in the same authoritative command transaction.
- People/capacity must remain visible in snapshots/checksums because logistics throughput is gameplay state, not presentation.

## Day/night invariants

- Day/night timing, raid rally timing, raid spawn cadence, and automatic raid cadence are authoritative Rust rules, not browser timers.
- The standard profile reaches raid time after 600 peaceful simulation ticks, then enters a 50-tick rally (5 seconds at the browser's standard 100 ms tick cadence). Manual `StartWave` enters the same authoritative rally instead of spawning a raider immediately.
- Starting a rally sends people to the nearest reachable refuge: a completed House with a free place, or the Town Hall, which always has room. No new jobs are assigned during rally; people already carrying material may finish their current delivery before sheltering. Late arrivals keep walking to their refuge while the raid suspends work, but deliver and collect nothing; interrupted cargo stays with its carrier until morning. The first raider spawns only when the full rally expires, and the rest of the wave enter on the authoritative spawn schedule.
- Rally is distinct from the active raid. The standard profile pauses production/carrier logistics only for the active raid schedule after rally; the rally itself remains live simulation so people can return. Natural forest regrowth remains authoritative world progression throughout.
- A raid remains active while either live raiders or scheduled raiders remain. Zero-live-raider gaps must not complete the wave, permit another raid, or resume paused economy systems.
- The day resets only after the full scheduled wave has completed.
- Presentation may display phase/countdown state but must not decide when rally starts or ends, when a wave starts, when a scheduled raider appears, when a wave completes, or whether economic systems advance.

## Tower-defense invariants

- Building placement happens on the authoritative grid.
- Buildings may shape routes but must not remove all valid routes from any active spawn or moving raider to the Town Hall.
- Frontier regions lie beyond the 21×21 home map and exist only in scenarios that list them (`FrontierRules`). A region is unknown, discovered, claimed or lost. A worker with an `Explore` duty reveals it; only a finished outpost, supplied by workers, claims it. Ask `cell_is_secured` or `is_active` before letting anything in a region work.
- When an outpost is destroyed, everything built in its region keeps its place, health and stock but stands idle, and people drop their work there at once. A new outpost restores it; the region does not have to be explored again. Raiders keep using the outer gates.
- Raid gates come from `raid_entrances`, never from fixed edge cells. The storage grid has room for the largest world; cells a scenario does not have are blocked in `Terrain`.
- Roads (`BuildingKind::Road`) speed up workers and raiders alike and block nobody. Routes minimize travel time, not steps; the speed ratio comes from `GameRules`. A building may replace a road.
- Gates are built like towers and start open. The player moves them by day and during the rally; from the first scheduled raider until the raid is over they are frozen, including gaps without live raiders. Nothing moves a gate automatically. Closing one is rejected when it would leave an entrance, an active raider, or required worker logistics without a way.
- Which cells block and which are roads is decided once per building change in the retained `Terrain`. Ask it instead of scanning buildings.
- Spawn gates and Town Hall cells are protected from ordinary building placement.
- Browser path previews, range displays, logistics displays, economy projections, and help/wiki text are advisory presentation; Rust remains authoritative for legality, production, transfer, spending, theft, movement, construction, and combat.

## ECS and reuse

- Compose typed component stores inside `raid-defense-core` over reusable low-level kernels such as `collection-kernels::SparseMap<T>` and `SparseSet`.
- Do not make `ecs-lab` a runtime dependency; it is an experiment/reference harness. Promote reusable low-level primitives through `rust-kernels` instead.
- Prefer components and systems over entity-specific inheritance or monolithic per-entity structs as buildings, towers, people, raiders, projectiles, effects, resources, and units grow.
- Keep game-specific components and systems in this repository unless a genuinely cross-repository low-level primitive emerges.

