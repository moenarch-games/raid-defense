# Repository agent guidance

`raid-defense` is a deterministic grid-based tower-defense/maul game built around an economy-versus-defense tradeoff. The repository has one authoritative game implementation: the Rust workspace under `crates/`.

Two folders have instructions of their own. Read them before you change something there or that depends on it: [the simulation](crates/raid-defense-core/AGENTS.md) (rules, economy, population, day and night, towers and raiders) and [the browser game](visualization/AGENTS.md) (interface, picture, touch).

## Authority

- `crates/raid-defense-core` owns ECS entity/component state, resources, population, housing, production, logistics, spending, theft, game rules, command validation, grid occupancy, pathfinding, deterministic simulation, replay, and checksums.
- `crates/raid-defense-wasm` is a translation boundary only. It may serialize and map values, but it must not own game rules.
- `visualization/` owns browser input, camera, 3D presentation, and explanatory reference content only. It must not recompute authoritative game outcomes.
- The gameplay plane is a 2D grid. Rendering may be fully 3D, but visual transforms must derive from authoritative Rust positions.

## Application and simulation boundary

- Use lightweight command/query separation only at the player/application boundary. Commands represent player intent such as placing or upgrading a structure or manually starting a wave.
- Deterministic simulation steps are not CQRS commands. The owner of the simulation clock must call `GameState::advance_tick` (or the direct WASM `advance_tick` adapter) rather than route live ticks through command serialization or a mediator/bus.
- Keep the legacy `AdvanceTick` command/DTO only as a compatibility and replay seam while older saved inputs and tools still depend on it. Do not build new hot paths on it.
- Pathfinding, ECS systems, production, logistics, combat, movement, forest regrowth, raid scheduling, and other per-tick work execute directly inside the Rust simulation.
- Read snapshots are presentation/query projections; they do not imply a separate asynchronous read store or eventual-consistency architecture.
- Do not introduce CQRS infrastructure into shared performance-oriented foundations such as tables, maps, charts, rendering, physics, or game-server/runtime internals merely for architectural uniformity.

## Determinism

- Every simulation outcome must be a pure consequence of initial seed, immutable rules, authoritative state, ordered player commands, and the exact sequence/count of deterministic simulation steps.
- Validate a command completely before mutating state. Rejected commands must leave state unchanged.
- Prefer integer or fixed-point representations for authoritative movement, logistics, economy, and combat rules.
- System iteration/order must be deterministic when it can affect outcomes; tie-break with stable entity identifiers where needed.
- Add replay or checksum coverage whenever a new component/system or rule can affect authoritative state.

## Save and resume invariants

- Browser persistence must not deserialize a snapshot into authoritative game state. Persist the initial seed plus the replay action log described in `docs/replay-contract.md` (accepted player actions stamped with their simulation tick, plus the `recorded_through_tick` cursor), then reconstruct through the real Rust/WASM engine.
- Simulation steps are not persisted as replay actions. Reconstruction must advance to each recorded tick exactly, and it should call the direct simulation-step API rather than serialize synthetic tick commands.
- Legacy saves containing `advance_ticks` runs or `advance_tick` command entries may be migrated for compatibility; do not emit new saves in that form.
- Persist an authoritative checksum with the save and fail closed on resume if replay does not reproduce that checksum.
- Rejected commands are not part of the replay because they must leave authoritative state unchanged.
- Save schema and WASM contract versions must be explicit. Incompatible or malformed saves must not be silently coerced into a different game.
- UI/settings persistence is separate from gameplay persistence and may contain presentation preferences only.

## Validation

- Preserve the hosted layer order: fast -> integration -> workflow -> e2e. Do not skip a failed required layer.
- A verified Markdown-only pull request may finish at the `fast` change-scope check. Missing/empty comparisons and non-documentation paths use all four tiers, as do main pushes and manual runs. Renames inspect both source and destination paths; a failing required code check is never bypassed.
- Keep cheap deterministic core checks ahead of browser or hosted acceptance.
- GitHub Pages is the primary integrated browser acceptance surface after merge.
- Do not treat missing, cancelled, or unavailable evidence as green.
- Browser acceptance must include a phone-sized touch viewport whenever interaction controls or battlefield input change.
- Start-menu changes must cover a complete new-game -> progress -> menu -> reload -> resume path so persistence evidence is bound to a real reconstructed game.

## Pull-request integration

Follow the current shared `coding-agent-conventions` rule `GIT-006` for approved PR integration, including explicit merge-queue submission when ready. Preserve this repository's review, validation, dependency, and owner-approval requirements.
