//! Exploring land beyond the home map, claiming it with an outpost, losing it to
//! raiders and winning it back.

use raid_defense_core::{
    Buildable, Cell, Command, EntityKind, EntitySnapshot, Event, FrontierSide, GameError,
    GameRules, GameState, PersonState, RaiderArchetype, RegionStatus, Roster, STANDARD_RULES,
    TowerArchetype, WaveGroupRules, is_town_cell,
};

const SEED: u64 = 7;

fn entities(state: &GameState, kind: EntityKind) -> Vec<EntitySnapshot> {
    state
        .snapshot()
        .entities
        .into_iter()
        .filter(|entity| entity.kind == kind)
        .collect()
}

fn rules(side: FrontierSide) -> GameRules {
    let mut rules = STANDARD_RULES;
    rules.cycle.automatic_raids = false;
    rules.economy.starting_wood = 500;
    rules.population.starting_people = 4;
    rules.population.base_capacity = 4;
    rules.roster = Roster::of(&Buildable::ALL);
    rules.frontier.region_count = 1;
    rules.frontier.regions[0].side = side;
    rules.raids.wave_plan.wave_count = 3;
    for wave in &mut rules.raids.wave_plan.waves[..3] {
        wave.group_count = 1;
        wave.groups[0] = WaveGroupRules {
            archetype: RaiderArchetype::Basic,
            count: 6,
        };
    }
    rules
}

fn status(state: &GameState) -> RegionStatus {
    state.snapshot().regions[0].status
}

fn in_region(state: &GameState, cell: Cell) -> bool {
    let region = state.snapshot().regions[0];
    cell.x >= region.first.x
        && cell.x <= region.last.x
        && cell.z >= region.first.z
        && cell.z <= region.last.z
}

fn advance_until(state: &mut GameState, what: &str, done: impl Fn(&GameState) -> bool) {
    let start = state.tick();
    while !done(state) {
        state.advance_tick();
        assert!(state.tick() < start + 20_000, "never happened: {what}");
    }
}

/// First cell of the region, counted from the home map outwards, that takes a
/// building.
fn free_region_cell(state: &GameState, build: impl Fn(i16, i16) -> Command) -> Cell {
    let region = state.snapshot().regions[0];
    let survey = region.side.survey_cell();
    let mut cells = (region.first.z..=region.last.z)
        .flat_map(|z| (region.first.x..=region.last.x).map(move |x| Cell::new(x, z)))
        .filter(|cell| state.validate_command(build(cell.x, cell.z)).is_ok())
        .collect::<Vec<_>>();
    cells.sort_by_key(|cell| ((cell.x - survey.x).abs() + (cell.z - survey.z).abs(), *cell));
    *cells.first().expect("the region must have room")
}

fn outpost(x: i16, z: i16) -> Command {
    Command::PlaceOutpost { x, z }
}

fn explored(side: FrontierSide) -> GameState {
    let mut state = GameState::with_rules(SEED, rules(side));
    state
        .apply(Command::ExploreRegion { region: 0 })
        .expect("expedition should start");
    advance_until(&mut state, "discovery", |state| {
        status(state) == RegionStatus::Discovered
    });
    state
}

fn claimed(side: FrontierSide) -> GameState {
    let mut state = explored(side);
    let cell = free_region_cell(&state, outpost);
    state
        .apply(outpost(cell.x, cell.z))
        .expect("outpost should be accepted");
    advance_until(&mut state, "claim", |state| {
        status(state) == RegionStatus::Claimed
    });
    state
}

#[test]
fn unknown_land_is_of_no_use_until_someone_has_been_there() {
    for side in [FrontierSide::East, FrontierSide::South] {
        let mut state = GameState::with_rules(SEED, rules(side));
        let snapshot = state.snapshot();
        let region = snapshot.regions[0];
        assert_eq!(region.status, RegionStatus::Unknown);
        assert!(
            (snapshot.grid_width, snapshot.grid_height)
                == (region.last.x + 1, snapshot.grid_height)
                || (snapshot.grid_width, snapshot.grid_height)
                    == (snapshot.grid_width, region.last.z + 1),
            "the world must reach to the end of the region"
        );
        assert_eq!(
            snapshot.entrances.len(),
            4,
            "raiders still use the home gates"
        );
        let survey = side.survey_cell();
        let before = state.checksum();
        for (command, error) in [
            (
                Command::PlaceSawmill {
                    x: survey.x,
                    z: survey.z,
                },
                GameError::RegionUnknown,
            ),
            (outpost(survey.x, survey.z), GameError::RegionUnknown),
            (outpost(5, 5), GameError::NotOnFrontier),
            (Command::ExploreRegion { region: 1 }, GameError::OutOfBounds),
            (Command::PlaceRoad { x: 25, z: 25 }, GameError::OutOfBounds),
        ] {
            assert_eq!(state.apply(command), Err(error), "{command:?}");
        }
        assert_eq!(state.checksum(), before);

        // Work goes on at home, and nobody cuts wood over there.
        state
            .apply(Command::PlaceSawmill { x: 1, z: 1 })
            .expect("sawmill should be accepted");
        for _ in 0..1_000 {
            state.advance_tick();
        }
        for forest in entities(&state, EntityKind::Forest) {
            if in_region(&state, forest.cell) {
                assert_eq!(forest.stored_wood, forest.wood_capacity);
                assert!(!forest.active);
            }
        }
    }
}

#[test]
fn a_worker_walks_there_and_reveals_the_region() {
    let mut state = GameState::with_rules(SEED, rules(FrontierSide::East));
    state
        .apply(Command::ExploreRegion { region: 0 })
        .expect("expedition should start");
    let explorer = state.snapshot().regions[0]
        .explorer
        .expect("someone must be on the way");
    assert_eq!(
        state.apply(Command::ExploreRegion { region: 0 }),
        Err(GameError::NothingToExplore),
        "one expedition is enough"
    );
    let survey = FrontierSide::East.survey_cell();
    let mut previous = None;
    let mut surveyed = false;
    while status(&state) == RegionStatus::Unknown {
        state.advance_tick();
        let person = entities(&state, EntityKind::Person)
            .into_iter()
            .find(|person| person.id == explorer)
            .expect("the explorer is an ordinary person");
        assert_eq!(person.cargo_wood, 0, "the explorer does no other work");
        if let Some(previous) = previous {
            let (x, z): (i32, i32) = previous;
            assert!(
                (person.x_milli - x).abs() + (person.z_milli - z).abs() <= 1_000,
                "nobody jumps"
            );
        }
        previous = Some((person.x_milli, person.z_milli));
        if person.person_state == Some(PersonState::AtPost) {
            assert_eq!(person.cell, survey);
            surveyed = true;
        }
        assert!(state.tick() < 5_000);
    }
    assert!(surveyed);
    assert!(state.snapshot().regions[0].explorer.is_none());
    assert_eq!(
        state.apply(Command::PlaceSawmill {
            x: survey.x,
            z: survey.z
        }),
        Err(GameError::RegionNotSecured),
        "knowing the land does not make it usable"
    );
}

#[test]
fn a_raid_interrupts_the_expedition_without_losing_progress() {
    let mut rules = rules(FrontierSide::East);
    rules.frontier.survey_ticks = 400;
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::ExploreRegion { region: 0 })
        .expect("expedition should start");
    advance_until(&mut state, "half of the survey", |state| {
        state.snapshot().regions[0].survey_ticks_remaining < 200
    });
    state.apply(Command::StartWave).expect("rally should start");
    advance_until(&mut state, "night", GameState::is_night);
    let left = state.snapshot().regions[0].survey_ticks_remaining;
    let explorer = state.snapshot().regions[0].explorer;
    assert!(left > 0 && left < 200);
    advance_until(&mut state, "morning", |state| state.completed_waves() == 1);
    let snapshot = state.snapshot();
    assert_eq!(snapshot.regions[0].survey_ticks_remaining, left);
    assert_eq!(snapshot.regions[0].explorer, explorer);
    advance_until(&mut state, "discovery", |state| {
        status(state) == RegionStatus::Discovered
    });
}

#[test]
fn only_a_finished_outpost_opens_the_land_and_the_new_front() {
    for side in [FrontierSide::East, FrontierSide::South] {
        let mut state = explored(side);
        let cell = free_region_cell(&state, outpost);
        let wood = state.wood();
        state
            .apply(outpost(cell.x, cell.z))
            .expect("outpost should be accepted");
        assert_eq!(state.wood(), wood, "workers bring the wood, nobody pays");
        assert_eq!(status(&state), RegionStatus::Discovered);
        assert_eq!(
            state.apply(outpost(cell.x + 1, cell.z)),
            Err(GameError::OutpostExists)
        );
        let capacity = state.wood_capacity();
        advance_until(&mut state, "claim", |state| {
            status(state) == RegionStatus::Claimed
        });
        assert_eq!(
            state.wood_capacity(),
            capacity + state.rules().frontier.outpost.wood_capacity,
            "the outpost stores wood, too"
        );

        // The land works like the home map now.
        let sawmill = free_region_cell(&state, |x, z| Command::PlaceSawmill { x, z });
        state
            .apply(Command::PlaceSawmill {
                x: sawmill.x,
                z: sawmill.z,
            })
            .expect("sawmill should be accepted");
        advance_until(&mut state, "wood from the region", |state| {
            entities(state, EntityKind::Forest)
                .iter()
                .any(|forest| in_region(state, forest.cell) && forest.stored_wood < 160)
        });

        // And raiders come from further out, on more ways than before.
        let entrances = state.snapshot().entrances;
        assert_eq!(entrances.len(), 6);
        state.apply(Command::StartWave).expect("rally should start");
        let mut from_region = false;
        while state.completed_waves() == 0 {
            state.advance_tick();
            from_region |= entities(&state, EntityKind::Raider)
                .iter()
                .any(|raider| in_region(&state, raider.cell));
        }
        assert!(from_region);
    }
}

/// A claimed region with a stocked store, a sawmill and a tower in it.
fn frontier_town(loot_damage_percent: u16) -> GameState {
    let mut rules = rules(FrontierSide::East);
    rules.raids.loot_damage_percent = loot_damage_percent;
    // Raiders have no room for more, so the outpost is where most of them stop.
    rules.raids.basic.wood_steal = 10;
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::ExploreRegion { region: 0 })
        .expect("expedition should start");
    advance_until(&mut state, "discovery", |state| {
        status(state) == RegionStatus::Discovered
    });
    let cell = free_region_cell(&state, outpost);
    state
        .apply(outpost(cell.x, cell.z))
        .expect("outpost should be accepted");
    advance_until(&mut state, "claim", |state| {
        status(state) == RegionStatus::Claimed
    });
    for build in [
        (|x, z| Command::PlaceSawmill { x, z }) as fn(i16, i16) -> Command,
        |x, z| Command::PlaceTower {
            x,
            z,
            archetype: TowerArchetype::Arrow,
        },
    ] {
        let cell = free_region_cell(&state, build);
        state
            .apply(build(cell.x, cell.z))
            .expect("building should be accepted");
    }
    advance_until(&mut state, "a stocked outpost and a tower", |state| {
        state.tower_count() == 1
            && entities(state, EntityKind::Outpost)[0].stored_wood > 60
            && entities(state, EntityKind::Sawmill)[0].stored_wood > 0
    });
    state
}

fn wood_in_world(state: &GameState) -> u32 {
    state
        .snapshot()
        .entities
        .iter()
        .map(|entity| entity.stored_wood + u32::from(entity.cargo_wood))
        .sum()
}

#[test]
fn a_damaged_outpost_keeps_its_claim() {
    let mut state = frontier_town(100);
    state.apply(Command::StartWave).expect("rally should start");
    advance_until(&mut state, "morning", |state| state.completed_waves() == 1);
    let outpost = entities(&state, EntityKind::Outpost)[0];
    assert!(outpost.health < outpost.max_health, "{outpost:?}");
    assert_eq!(status(&state), RegionStatus::Claimed);
}

#[test]
fn losing_the_outpost_idles_the_region_until_workers_rebuild_it() {
    let mut state = frontier_town(2_000);
    let world = wood_in_world(&state);
    state.apply(Command::StartWave).expect("rally should start");
    let mut escaped = 0;
    let mut lost = 0;
    while state.completed_waves() == 0 {
        if let Event::TickAdvanced {
            wood_escaped,
            regions_lost,
            ..
        } = state.advance_tick()
        {
            escaped += u32::from(wood_escaped);
            lost += regions_lost;
        }
        if status(&state) == RegionStatus::Lost {
            for person in entities(&state, EntityKind::Person) {
                assert!(
                    !matches!(
                        person.person_state,
                        Some(PersonState::HarvestingForest | PersonState::ToForest)
                    ),
                    "nobody goes on working out there"
                );
            }
        }
    }
    assert_eq!(lost, 1);
    assert_eq!(status(&state), RegionStatus::Lost);
    assert!(entities(&state, EntityKind::Outpost).is_empty());
    assert_eq!(wood_in_world(&state) + escaped, world);

    // Everything else still stands, but does nothing.
    let sawmill = entities(&state, EntityKind::Sawmill)[0];
    let tower = entities(&state, EntityKind::Tower)[0];
    assert!(!sawmill.active && !tower.active);
    let stock = sawmill.stored_wood;
    assert!(stock > 0);
    assert_eq!(
        state.apply(Command::UpgradeTower {
            x: tower.cell.x,
            z: tower.cell.z
        }),
        Err(GameError::RegionNotSecured)
    );
    for _ in 0..600 {
        state.advance_tick();
    }
    assert_eq!(entities(&state, EntityKind::Sawmill)[0].stored_wood, stock);
    let snapshot = state.snapshot();
    assert_eq!(
        snapshot.entrances.len(),
        6,
        "the front does not move back with the claim"
    );

    // The land is known already; a new outpost is all it takes.
    let cell = free_region_cell(&state, outpost);
    state
        .apply(outpost(cell.x, cell.z))
        .expect("a new outpost should be accepted");
    assert!(!entities(&state, EntityKind::Tower)[0].active);
    advance_until(&mut state, "the second claim", |state| {
        status(state) == RegionStatus::Claimed
    });
    assert!(entities(&state, EntityKind::Tower)[0].active);
    assert!(entities(&state, EntityKind::Sawmill)[0].active);
    advance_until(&mut state, "work at the old sawmill", |state| {
        entities(state, EntityKind::Sawmill)[0].stored_wood != stock
    });
}

#[test]
fn an_idle_tower_does_not_shoot() {
    let mut state = frontier_town(2_000);
    state.apply(Command::StartWave).expect("rally should start");
    advance_until(&mut state, "morning", |state| state.completed_waves() == 1);
    assert_eq!(status(&state), RegionStatus::Lost);
    state.apply(Command::StartWave).expect("rally should start");
    let mut shots = 0;
    while state.completed_waves() == 1 {
        if let Event::TickAdvanced { shots: fired, .. } = state.advance_tick() {
            shots += fired;
        }
    }
    assert_eq!(shots, 0);
}

#[test]
fn without_a_free_worker_there_is_no_expedition() {
    let mut rules = rules(FrontierSide::East);
    rules.population.starting_people = 1;
    rules.population.base_capacity = 1;
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceSawmill { x: 1, z: 1 })
        .expect("sawmill should be accepted");
    advance_until(&mut state, "a loaded worker", |state| {
        entities(state, EntityKind::Person)[0].cargo_wood > 0
    });
    let before = state.checksum();
    assert_eq!(
        state.apply(Command::ExploreRegion { region: 0 }),
        Err(GameError::NoFreeWorker)
    );
    assert_eq!(state.checksum(), before);
}

#[test]
fn both_regions_can_belong_to_one_scenario_and_the_run_replays() {
    let run = || {
        let mut rules = rules(FrontierSide::East);
        rules.frontier.region_count = 2;
        rules.frontier.regions[1].side = FrontierSide::South;
        let mut state = GameState::with_rules(SEED, rules);
        for region in 0..2 {
            state
                .apply(Command::ExploreRegion { region })
                .expect("expedition should start");
        }
        advance_until(&mut state, "both discoveries", |state| {
            state
                .snapshot()
                .regions
                .iter()
                .all(|region| region.status == RegionStatus::Discovered)
        });
        let entities = state.snapshot().entities;
        assert!(entities.iter().any(|entity| entity.cell.x > 20));
        assert!(entities.iter().any(|entity| entity.cell.z > 20));
        for person in entities.iter().filter(|e| e.kind == EntityKind::Person) {
            assert!(person.health > 0);
        }
        advance_until(&mut state, "everyone home", |state| {
            state
                .snapshot()
                .entities
                .iter()
                .filter(|entity| entity.kind == EntityKind::Person)
                .all(|person| is_town_cell(person.cell))
        });
        state.checksum()
    };
    assert_eq!(run(), run());
    let claim = || claimed(FrontierSide::South).checksum();
    assert_eq!(claim(), claim());
}
