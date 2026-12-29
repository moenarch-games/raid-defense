//! Workers shelter in Houses or the Town Hall during raids, and full settlement
//! storage never stops construction.

use raid_defense_core::{
    Cell, Command, EntityKind, EntitySnapshot, GameRules, GameState, PersonState, STANDARD_RULES,
    TowerArchetype, is_town_cell,
};

const SEED: u64 = 7;

fn people(state: &GameState) -> Vec<EntitySnapshot> {
    entities(state, EntityKind::Person)
}

fn entities(state: &GameState, kind: EntityKind) -> Vec<EntitySnapshot> {
    state
        .snapshot()
        .entities
        .into_iter()
        .filter(|entity| entity.kind == kind)
        .collect()
}

fn advance(state: &mut GameState, ticks: u32) {
    for _ in 0..ticks {
        state.advance_tick();
    }
}

fn wood_everywhere(state: &GameState) -> u32 {
    state
        .snapshot()
        .entities
        .iter()
        .map(|entity| entity.stored_wood + u32::from(entity.cargo_wood))
        .sum()
}

fn shelter_rules() -> GameRules {
    let mut rules = STANDARD_RULES;
    rules.cycle.automatic_raids = false;
    rules.buildings.house.unlock_completed_waves = 0;
    rules
}

/// Advance until someone with empty hands is close to the house.
fn wait_for_a_free_worker_near(state: &mut GameState, house: Cell) {
    let start = state.tick();
    while !people(state).iter().any(|person| {
        person.cargo_wood == 0
            && (person.cell.x - house.x).abs() + (person.cell.z - house.z).abs() <= 3
    }) {
        state.advance_tick();
        assert!(state.tick() < start + 2_000, "nobody ever came near");
    }
}

/// A sawmill in the west with a House beside it, both far from the Town Hall.
fn settlement_with_house(rules: GameRules) -> (GameState, Cell) {
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceSawmill { x: 1, z: 1 })
        .expect("sawmill should be accepted");
    let house = Cell::new(2, 3);
    state
        .apply(Command::PlaceHouse {
            x: house.x,
            z: house.z,
        })
        .expect("house should be accepted");
    (state, house)
}

#[test]
fn a_tower_is_built_while_settlement_storage_is_full() {
    let mut rules = STANDARD_RULES;
    rules.cycle.automatic_raids = false;
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceSawmill { x: 1, z: 1 })
        .expect("sawmill should be accepted");
    advance(&mut state, 12_000);
    assert_eq!(state.wood(), state.wood_capacity(), "storage must be full");
    assert!(
        people(&state).iter().all(|person| person.cargo_wood > 0),
        "every worker must hold wood that fits nowhere"
    );

    state
        .apply(Command::PlaceTower {
            x: 5,
            z: 5,
            archetype: TowerArchetype::Arrow,
        })
        .expect("tower should be accepted");
    advance(&mut state, 1_000);
    assert_eq!(state.tower_count(), 1, "the held wood must reach the site");
}

#[test]
fn workers_shelter_in_the_nearest_house_and_go_back_to_work_after_the_raid() {
    let (mut state, house) = settlement_with_house(shelter_rules());
    wait_for_a_free_worker_near(&mut state, house);
    state.apply(Command::StartWave).expect("rally should start");
    let mut entered = false;
    for _ in 0..state.rules().cycle.raid_rally_ticks {
        state.advance_tick();
        for person in people(&state) {
            if person.person_state == Some(PersonState::Sheltered) && person.cell == house {
                entered = true;
            }
        }
    }
    assert!(entered, "someone must reach the house on foot");
    assert!(state.is_night());

    let house_id = entities(&state, EntityKind::House)[0].id;
    let capacity = usize::from(state.rules().buildings.house.population_capacity);
    let sheltered = people(&state)
        .iter()
        .filter(|person| person.person_target_entity == Some(house_id))
        .count();
    assert!((1..=capacity).contains(&sheltered), "{sheltered} in house");

    while state.is_night() {
        state.advance_tick();
    }
    advance(&mut state, 5);
    assert!(
        people(&state)
            .iter()
            .all(|person| person.person_state != Some(PersonState::Sheltered)),
        "everyone must return to work in the morning"
    );
}

#[test]
fn without_houses_everyone_uses_the_town_hall() {
    let mut state = GameState::with_rules(SEED, shelter_rules());
    state
        .apply(Command::PlaceSawmill { x: 1, z: 1 })
        .expect("sawmill should be accepted");
    advance(&mut state, 200);
    state.apply(Command::StartWave).expect("rally should start");
    let rally_ticks = u32::from(state.rules().cycle.raid_rally_ticks);
    advance(&mut state, rally_ticks + 20);
    assert!(state.is_night());
    for person in people(&state) {
        assert!(is_town_cell(person.cell), "{person:?}");
        assert!(matches!(
            person.person_state,
            Some(PersonState::IdleAtTownHall | PersonState::Sheltered)
        ));
    }
}

#[test]
fn late_workers_walk_on_during_the_raid_and_keep_their_cargo() {
    let mut rules = shelter_rules();
    rules.cycle.raid_rally_ticks = 1;
    rules.raids.speed_milli = 50;
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceSawmill { x: 1, z: 1 })
        .expect("sawmill should be accepted");
    // Wait until someone carries wood far away from the Town Hall.
    let mut waited = 0;
    while !people(&state)
        .iter()
        .any(|person| person.cargo_wood > 0 && person.cell.x < 4)
    {
        state.advance_tick();
        waited += 1;
        assert!(waited < 600, "no worker ever carried wood");
    }
    state.apply(Command::StartWave).expect("rally should start");
    state.advance_tick();
    assert!(state.is_night());
    let (wood, total) = (state.wood(), wood_everywhere(&state));
    let before = people(&state);
    assert!(
        before
            .iter()
            .any(|person| person.person_state == Some(PersonState::ToTownHall)),
        "someone must still be outside"
    );
    advance(&mut state, 60);
    assert!(state.is_night());
    for (person, earlier) in people(&state).iter().zip(&before) {
        assert!(is_town_cell(person.cell), "{person:?}");
        assert_eq!(person.cargo_wood, earlier.cargo_wood);
    }
    assert_eq!(state.wood(), wood, "nothing is delivered during a raid");
    assert_eq!(wood_everywhere(&state), total);
}

#[test]
fn a_house_with_someone_inside_cannot_be_sealed_and_the_run_replays() {
    let (mut state, house) = settlement_with_house(shelter_rules());
    wait_for_a_free_worker_near(&mut state, house);
    state.apply(Command::StartWave).expect("rally should start");
    advance(&mut state, 49);
    let inside = people(&state)
        .iter()
        .any(|person| person.person_state == Some(PersonState::Sheltered) && person.cell == house);
    assert!(inside);
    let mut accepted = 0;
    let mut commands = Vec::new();
    for (dx, dz) in [(0, -1), (1, 0), (0, 1), (-1, 0)] {
        let command = Command::PlaceTower {
            x: house.x + dx,
            z: house.z + dz,
            archetype: TowerArchetype::Arrow,
        };
        if state.apply(command).is_ok() {
            accepted += 1;
            commands.push(command);
        }
    }
    assert!(accepted < 4, "the last way out must stay open");

    let (mut again, house) = settlement_with_house(shelter_rules());
    wait_for_a_free_worker_near(&mut again, house);
    again.apply(Command::StartWave).expect("rally should start");
    advance(&mut again, 49);
    for command in commands {
        again.apply(command).expect("same command must be accepted");
    }
    advance(&mut state, 900);
    advance(&mut again, 900);
    assert_eq!(state.checksum(), again.checksum());
}
