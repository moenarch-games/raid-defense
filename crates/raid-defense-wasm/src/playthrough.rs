//! A simple scripted player that plays the shipped scenario files to the end.
//!
//! It checks that a scenario can be won with sensible play, and that the tools
//! it introduces matter. The script uses only player commands: a list of things
//! to build, each as soon as it can be paid, then upgrades.

use raid_defense_core::{
    Buildable, Cell, Command, EntityKind, EntitySnapshot, Event, GameRules, GameState,
    ObjectiveSnapshot, RegionStatus, TowerArchetype, is_town_cell, town_center,
};

#[derive(Debug)]
pub(crate) struct Outcome {
    pub(crate) completed_waves: u32,
    pub(crate) town_health: u16,
    pub(crate) wood_stolen: u32,
    pub(crate) wood_gathered: u32,
    pub(crate) objectives: Vec<ObjectiveSnapshot>,
}

fn distance(a: Cell, b: Cell) -> i32 {
    i32::from((a.x - b.x).abs()) + i32::from((a.z - b.z).abs())
}

fn entities(state: &GameState, kind: EntityKind) -> Vec<EntitySnapshot> {
    state
        .snapshot()
        .entities
        .into_iter()
        .filter(|entity| entity.kind == kind)
        .collect()
}

fn command(buildable: Buildable, cell: Cell) -> Command {
    let (x, z) = (cell.x, cell.z);
    let tower = |archetype| Command::PlaceTower { x, z, archetype };
    match buildable {
        Buildable::Sawmill => Command::PlaceSawmill { x, z },
        Buildable::StorageHouse => Command::PlaceStorageHouse { x, z },
        Buildable::House => Command::PlaceHouse { x, z },
        Buildable::Road => Command::PlaceRoad { x, z },
        Buildable::Gate => Command::PlaceGate { x, z },
        Buildable::Workshop => Command::PlaceWorkshop { x, z },
        Buildable::Outpost => Command::PlaceOutpost { x, z },
        Buildable::ArrowTower => tower(TowerArchetype::Arrow),
        Buildable::CannonTower => tower(TowerArchetype::Cannon),
        Buildable::PrecisionTower => tower(TowerArchetype::Precision),
        Buildable::SiegeTower => tower(TowerArchetype::Siege),
    }
}

fn cost(rules: &GameRules, buildable: Buildable) -> u32 {
    match buildable {
        Buildable::Sawmill => rules.buildings.sawmill.wood_cost,
        Buildable::StorageHouse => rules.buildings.storage_house.wood_cost,
        Buildable::House => rules.buildings.house.wood_cost,
        Buildable::Road => rules.buildings.road.wood_cost,
        Buildable::Gate => rules.buildings.gate.wood_cost,
        Buildable::Workshop => rules.buildings.workshop.wood_cost,
        Buildable::Outpost => rules.frontier.outpost.wood_cost,
        Buildable::ArrowTower => rules.towers.arrow.build_cost,
        Buildable::CannonTower => rules.towers.cannon.build_cost,
        Buildable::PrecisionTower => rules.towers.precision.build_cost,
        Buildable::SiegeTower => rules.towers.siege.build_cost,
    }
}

/// Sawmills go next to forests near the town, towers around the town in turn on
/// every side, everything else close to the town.
fn best_cell(state: &GameState, buildable: Buildable) -> Option<Cell> {
    let snapshot = state.snapshot();
    let forests = entities(state, EntityKind::Forest);
    let towers = entities(state, EntityKind::Tower);
    let town = town_center();
    let mut cells = (0..snapshot.grid_height)
        .flat_map(|z| (0..snapshot.grid_width).map(move |x| Cell::new(x, z)))
        .filter(|cell| !is_town_cell(*cell))
        .collect::<Vec<_>>();
    // Rank first and validate in that order: checking a placement is the slow part.
    cells.sort_by_key(|cell| {
        let from_town = distance(*cell, town);
        let score = match buildable {
            Buildable::Sawmill => {
                let mut near = forests
                    .iter()
                    .map(|forest| distance(*cell, forest.cell))
                    .collect::<Vec<_>>();
                near.sort_unstable();
                near.iter().take(3).sum::<i32>() * 2 + from_town
            }
            Buildable::ArrowTower
            | Buildable::CannonTower
            | Buildable::PrecisionTower
            | Buildable::SiegeTower => {
                let crowding = towers
                    .iter()
                    .map(|tower| (6 - distance(*cell, tower.cell)).max(0))
                    .sum::<i32>();
                (from_town - 4).abs() * 4 + crowding
            }
            _ => (from_town - 5).abs(),
        };
        (score, *cell)
    });
    cells
        .into_iter()
        .find(|cell| state.validate_command(command(buildable, *cell)).is_ok())
}

/// Give every tower that needs a crew one, as soon as enough people are free.
fn staff_siege_towers(state: &mut GameState) {
    for tower in entities(state, EntityKind::Tower) {
        if tower.tower_level > 0 && tower.crew_assigned < tower.crew_needed {
            let order = Command::SetTowerCrew {
                x: tower.cell.x,
                z: tower.cell.z,
                crew: tower.crew_needed,
            };
            // Not enough free people yet is an ordinary answer here.
            let _ = state.apply(order);
        }
    }
}

/// Look at the next unknown region once the settlement stands on its own feet.
fn explore_next_region(state: &mut GameState) {
    let regions = state.snapshot().regions;
    let settled = regions
        .iter()
        .all(|region| matches!(region.status, RegionStatus::Unknown | RegionStatus::Claimed));
    if settled
        && state.tower_count() >= 3
        && let Some(region) = regions
            .iter()
            .find(|region| region.status == RegionStatus::Unknown)
    {
        // Everyone being busy is an ordinary answer here, too.
        let _ = state.apply(Command::ExploreRegion { region: region.id });
    }
}

/// Play one game. Each entry of `plan` is built as soon as it can be paid;
/// after that, spare wood goes into tower upgrades.
pub(crate) fn play(rules: GameRules, seed: u64, plan: &[Buildable]) -> Outcome {
    play_from_raid(rules, seed, plan, 0)
}

/// The same player, but idle until this many raids have looted the settlement.
pub(crate) fn play_from_raid(
    rules: GameRules,
    seed: u64,
    plan: &[Buildable],
    first_raid: u32,
) -> Outcome {
    let mut state = GameState::with_rules(seed, rules);
    let waves = u32::from(rules.raids.wave_plan.wave_count);
    let mut wood_stolen = 0;
    let mut wood_gathered = 0;
    let mut plan = plan.to_vec();
    while state.completed_waves() < waves && state.town_health() > 0 {
        assert!(state.tick() < 200_000, "the game must end");
        // Deciding every few ticks is plenty and keeps the test quick.
        if state.completed_waves() >= first_raid && state.tick() % 10 == 0 {
            staff_siege_towers(&mut state);
            explore_next_region(&mut state);
            // Locked buildings keep their place in the plan until they unlock.
            let next = plan.iter().position(|next| match next {
                Buildable::House => state.houses_unlocked(),
                Buildable::Outpost => state.snapshot().regions.iter().any(|region| {
                    matches!(region.status, RegionStatus::Discovered | RegionStatus::Lost)
                }),
                _ => true,
            });
            if let Some(index) = next {
                let next = plan[index];
                if state.wood() >= cost(&rules, next)
                    && let Some(cell) = best_cell(&state, next)
                {
                    state
                        .apply(command(next, cell))
                        .expect("a validated command must be accepted");
                    plan.remove(index);
                }
            } else if let Some(tower) = entities(&state, EntityKind::Tower)
                .into_iter()
                .filter(|tower| {
                    tower
                        .upgrade_cost
                        .is_some_and(|cost| state.wood() > cost + 60)
                })
                .min_by_key(|tower| (tower.tower_level, tower.id))
            {
                state
                    .apply(Command::UpgradeTower {
                        x: tower.cell.x,
                        z: tower.cell.z,
                    })
                    .expect("an affordable upgrade must be accepted");
            }
        }
        if let Event::TickAdvanced {
            wood_stolen: taken,
            wood_produced,
            ..
        } = state.advance_tick()
        {
            wood_stolen += u32::from(taken);
            wood_gathered += u32::from(wood_produced);
        }
    }
    Outcome {
        completed_waves: state.completed_waves(),
        town_health: state.town_health(),
        wood_stolen,
        wood_gathered,
        objectives: state.objectives(),
    }
}
