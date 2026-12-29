//! Roads speed up workers and raiders alike. Gates redirect raids, but only by
//! day, and never by closing the last way.

use std::collections::BTreeMap;

use raid_defense_core::{
    Cell, Command, EntityKind, EntitySnapshot, Event, GameError, GameRules, GameState, PersonState,
    RulesError, STANDARD_RULES,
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

fn rules() -> GameRules {
    let mut rules = STANDARD_RULES;
    rules.cycle.automatic_raids = false;
    rules.economy.starting_wood = 500;
    rules.buildings.road.wood_cost = 0;
    rules.buildings.storage_house.wood_cost = 1;
    rules.buildings.gate.wood_cost = 8;
    rules
}

fn build_road(state: &mut GameState, cells: impl IntoIterator<Item = Cell>) -> usize {
    cells
        .into_iter()
        .filter(|cell| {
            state
                .apply(Command::PlaceRoad {
                    x: cell.x,
                    z: cell.z,
                })
                .is_ok()
        })
        .count()
}

/// Ticks of the quickest loaded walk from a sawmill to the Town Hall.
fn delivery_time(with_road: bool) -> u64 {
    let mut rules = rules();
    rules.economy.starting_wood = 100;
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceSawmill { x: 10, z: 2 })
        .expect("sawmill should be accepted");
    if with_road {
        assert!(build_road(&mut state, (3..9).map(|z| Cell::new(10, z))) >= 4);
    }
    let mut started = BTreeMap::new();
    let mut quickest = u64::MAX;
    for _ in 0..2_000 {
        state.advance_tick();
        for person in entities(&state, EntityKind::Person) {
            if person.person_state == Some(PersonState::ToStorage) {
                started.entry(person.id).or_insert(state.tick());
            } else if let Some(start) = started.remove(&person.id) {
                quickest = quickest.min(state.tick() - start);
            }
        }
    }
    quickest
}

/// Tick at which the first raider steals something.
fn theft_time(with_roads: bool) -> u64 {
    let mut state = GameState::with_rules(SEED, rules());
    if with_roads {
        build_road(
            &mut state,
            (1..9)
                .map(|z| Cell::new(10, z))
                .chain((12..20).map(|z| Cell::new(10, z)))
                .chain((1..9).map(|x| Cell::new(x, 10)))
                .chain((12..20).map(|x| Cell::new(x, 10))),
        );
    }
    state.apply(Command::StartWave).expect("rally should start");
    loop {
        if let Event::TickAdvanced { wood_stolen, .. } = state.advance_tick()
            && wood_stolen > 0
        {
            return state.tick();
        }
        assert!(state.tick() < 5_000);
    }
}

#[test]
fn roads_speed_up_workers_and_raiders() {
    let (path, road) = (delivery_time(false), delivery_time(true));
    assert!(
        road * 4 < path * 3,
        "workers: {road} with a road, {path} without"
    );
    let (path, road) = (theft_time(false), theft_time(true));
    assert!(road < path, "raiders: {road} with roads, {path} without");
}

#[test]
fn roads_block_nobody_and_give_way_to_buildings() {
    let mut state = GameState::with_rules(SEED, rules());
    for (cell, error) in [
        (Cell::new(10, 10), GameError::ProtectedCell),
        (Cell::new(10, 0), GameError::ProtectedCell),
        (Cell::new(-1, 3), GameError::OutOfBounds),
    ] {
        let before = state.checksum();
        assert_eq!(
            state.apply(Command::PlaceRoad {
                x: cell.x,
                z: cell.z
            }),
            Err(error)
        );
        assert_eq!(state.checksum(), before);
    }
    // A full row of road closes nothing.
    assert!(build_road(&mut state, (0..21).map(|x| Cell::new(x, 8))) > 15);
    assert_eq!(
        state.apply(Command::PlaceRoad { x: 10, z: 8 }),
        Err(GameError::CellOccupied)
    );
    let roads = entities(&state, EntityKind::Road).len();
    state
        .apply(Command::PlaceStorageHouse { x: 10, z: 8 })
        .expect("a building may replace a road");
    assert_eq!(entities(&state, EntityKind::Road).len(), roads - 1);

    let mut invalid = rules();
    invalid.buildings.road.speed_percent = 90;
    assert_eq!(invalid.validate(), Err(RulesError::InvalidRoadSpeed));
    let mut faster = rules();
    faster.buildings.road.speed_percent += 1;
    assert_ne!(faster.fingerprint(), rules().fingerprint());
}

const GATE: Cell = Cell::new(10, 4);

/// A row of stores north of the Town Hall with a finished gate in its middle.
fn walled_settlement() -> GameState {
    let mut state = GameState::with_rules(SEED, rules());
    let mut wall = 0;
    for x in 5..=15 {
        if x != GATE.x
            && state
                .apply(Command::PlaceStorageHouse { x, z: GATE.z })
                .is_ok()
        {
            wall += 1;
        }
    }
    assert!(wall >= 8, "the wall needs to be long enough to matter");
    state
        .apply(Command::PlaceGate {
            x: GATE.x,
            z: GATE.z,
        })
        .expect("gate should be accepted");
    assert_eq!(
        state.apply(Command::SetGate {
            x: GATE.x,
            z: GATE.z,
            open: false
        }),
        Err(GameError::NoGate),
        "an unfinished gate cannot be moved"
    );
    while state.construction_site_count() > 0
        || entities(&state, EntityKind::Gate)[0].under_construction
    {
        state.advance_tick();
        assert!(state.tick() < 5_000, "workers must finish the gate");
    }
    state
}

fn set_gate(state: &mut GameState, open: bool) -> Result<Event, GameError> {
    state.apply(Command::SetGate {
        x: GATE.x,
        z: GATE.z,
        open,
    })
}

/// Whether any raider of the next raid walks through the gate.
fn raid_uses_gate(state: &mut GameState) -> bool {
    let wave = state.completed_waves() + 1;
    state.apply(Command::StartWave).expect("rally should start");
    let mut used = false;
    while state.completed_waves() < wave {
        state.advance_tick();
        used |= entities(state, EntityKind::Raider)
            .iter()
            .any(|raider| raider.cell == GATE);
        assert!(state.tick() < 50_000, "the raid must end");
    }
    used
}

#[test]
fn a_closed_gate_sends_the_raid_around() {
    let mut state = walled_settlement();
    let open = entities(&state, EntityKind::Gate)[0];
    assert_eq!(open.gate_open, Some(true));
    assert!(raid_uses_gate(&mut state), "the open gate is the short way");

    set_gate(&mut state, false).expect("the gate may be closed by day");
    assert!(
        !raid_uses_gate(&mut state),
        "the closed gate stops everyone"
    );
    assert_eq!(
        entities(&state, EntityKind::Gate)[0].gate_open,
        Some(false),
        "nothing opens the gate on its own"
    );

    set_gate(&mut state, true).expect("the gate may be opened again");
    assert!(raid_uses_gate(&mut state));
}

#[test]
fn gates_move_in_the_rally_but_not_during_the_raid() {
    let mut rules = rules();
    rules.raids.raiders_per_wave = 2;
    rules.raids.spawn_interval_ticks = 400;
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceGate {
            x: GATE.x,
            z: GATE.z,
        })
        .expect("gate should be accepted");
    for _ in 0..600 {
        state.advance_tick();
    }
    state.apply(Command::StartWave).expect("rally should start");
    set_gate(&mut state, false).expect("the rally still allows it");
    set_gate(&mut state, true).expect("in both directions");
    while !state.is_night() {
        state.advance_tick();
    }
    let mut gap = false;
    while state.is_night() {
        gap |= state.raider_count() == 0;
        let before = state.checksum();
        for open in [true, false] {
            assert_eq!(set_gate(&mut state, open), Err(GameError::GateLocked));
        }
        assert_eq!(state.checksum(), before);
        state.advance_tick();
    }
    assert!(gap, "the lock must also hold while no raider is on the map");
    set_gate(&mut state, false).expect("the next day allows it again");
}

#[test]
fn a_gate_never_closes_the_last_way() {
    let mut state = GameState::with_rules(SEED, rules());
    // The north entrance has three neighbors: two walls and the gate.
    for (x, z) in [(9, 0), (11, 0)] {
        state
            .apply(Command::PlaceStorageHouse { x, z })
            .expect("wall should be accepted");
    }
    state
        .apply(Command::PlaceGate { x: 10, z: 1 })
        .expect("gate should be accepted");
    for _ in 0..600 {
        state.advance_tick();
    }
    let before = state.checksum();
    assert_eq!(
        state.apply(Command::SetGate {
            x: 10,
            z: 1,
            open: false
        }),
        Err(GameError::GateSealsRoute)
    );
    assert_eq!(state.checksum(), before);
    assert_eq!(entities(&state, EntityKind::Gate)[0].gate_open, Some(true));
}

#[test]
fn routes_replay_to_the_same_checksum() {
    let run = || {
        let mut state = walled_settlement();
        build_road(&mut state, (5..9).map(|z| Cell::new(10, z)));
        set_gate(&mut state, false).expect("the gate may be closed by day");
        raid_uses_gate(&mut state);
        state.checksum()
    };
    assert_eq!(run(), run());
}
