//! Raiders carry stolen wood to a gate. Killed on the way they drop it, and
//! workers bring it back by day.

use raid_defense_core::{
    Command, EntityKind, EntitySnapshot, Event, GameRules, GameState, PersonState, STANDARD_RULES,
    TowerArchetype,
};

const SEED: u64 = 7;

#[derive(Default)]
struct Totals {
    stolen: u32,
    escaped: u32,
    dropped: u32,
    recovered: u32,
}

fn entities(state: &GameState, kind: EntityKind) -> Vec<EntitySnapshot> {
    state
        .snapshot()
        .entities
        .into_iter()
        .filter(|entity| entity.kind == kind)
        .collect()
}

fn wood_in_world(state: &GameState) -> u32 {
    state
        .snapshot()
        .entities
        .iter()
        .map(|entity| entity.stored_wood + u32::from(entity.cargo_wood))
        .sum()
}

/// Advance one tick and check that wood only leaves the world by escaping.
/// Forest stock is part of the world, so gathering moves wood as well.
fn tick(state: &mut GameState, totals: &mut Totals) {
    let before = wood_in_world(state);
    let Event::TickAdvanced {
        wood_stolen,
        wood_escaped,
        wood_dropped,
        wood_recovered,
        ..
    } = state.advance_tick()
    else {
        unreachable!("advancing a tick reports a tick");
    };
    assert_eq!(
        before,
        wood_in_world(state) + u32::from(wood_escaped),
        "wood must be conserved at tick {}",
        state.tick()
    );
    totals.stolen += u32::from(wood_stolen);
    totals.escaped += u32::from(wood_escaped);
    totals.dropped += u32::from(wood_dropped);
    totals.recovered += u32::from(wood_recovered);
}

fn raid_rules(health: u16) -> GameRules {
    let mut rules = STANDARD_RULES;
    rules.cycle.automatic_raids = false;
    rules.raids.raiders_per_wave = 1;
    rules.raids.base_health = health;
    rules
}

/// One raider against a tower beside the Town Hall.
fn guarded_raid(health: u16) -> (GameState, Totals) {
    let mut state = GameState::with_rules(SEED, raid_rules(health));
    state
        .apply(Command::PlaceTower {
            x: 8,
            z: 8,
            archetype: TowerArchetype::Arrow,
        })
        .expect("tower should be accepted");
    while state.tower_count() == 0 {
        state.advance_tick();
    }
    state.apply(Command::StartWave).expect("rally should start");
    let mut totals = Totals::default();
    while state.completed_waves() == 0 {
        tick(&mut state, &mut totals);
        assert!(state.tick() < 5_000, "the raid must end");
    }
    (state, totals)
}

#[test]
fn an_unopposed_raider_carries_its_loot_out_of_the_map() {
    let mut state = GameState::with_rules(SEED, raid_rules(30));
    let wood = state.wood();
    state.apply(Command::StartWave).expect("rally should start");
    let mut totals = Totals::default();
    let mut seen_loaded = false;
    while state.completed_waves() == 0 {
        tick(&mut state, &mut totals);
        for raider in entities(&state, EntityKind::Raider) {
            assert_eq!(raider.raider_escaping, raider.cargo_wood > 0);
            seen_loaded |= raider.raider_escaping;
        }
    }
    assert!(seen_loaded, "the loaded raider must be visible on its way");
    let steal = state.rules().raids.base_wood_steal;
    assert_eq!(totals.stolen, steal);
    assert_eq!(totals.escaped, steal);
    assert_eq!(state.wood(), wood - steal);
    assert!(entities(&state, EntityKind::Loot).is_empty());
}

#[test]
fn a_raider_killed_with_its_loot_drops_it_for_the_workers() {
    let (mut state, mut totals) = guarded_raid(40);
    assert!(totals.dropped > 0, "the raider must die on its way out");
    assert_eq!(totals.escaped, 0);
    let drops = entities(&state, EntityKind::Loot);
    assert_eq!(drops.len(), 1);
    assert_eq!(drops[0].stored_wood, totals.dropped);
    let wood = state.wood();

    let mut fetched = false;
    for _ in 0..400 {
        tick(&mut state, &mut totals);
        fetched |= entities(&state, EntityKind::Person)
            .iter()
            .any(|person| person.person_state == Some(PersonState::ToLoot));
    }
    assert!(fetched, "a worker must walk to the drop");
    assert_eq!(totals.recovered, totals.dropped);
    assert!(entities(&state, EntityKind::Loot).is_empty());
    assert_eq!(state.wood(), wood + totals.dropped);
}

#[test]
fn drops_wait_until_storage_has_room() {
    let (mut state, mut totals) = guarded_raid(40);
    let dropped = totals.dropped;
    assert!(dropped > 0);
    // The same raid, but in a settlement whose store is full afterwards.
    let mut rules = raid_rules(40);
    rules.economy.starting_wood = 120;
    rules.economy.town_wood_capacity = 120;
    let mut full = GameState::with_rules(SEED, rules);
    full.apply(Command::PlaceTower {
        x: 8,
        z: 8,
        archetype: TowerArchetype::Arrow,
    })
    .expect("tower should be accepted");
    full.apply(Command::PlaceSawmill { x: 1, z: 1 })
        .expect("sawmill should be accepted");
    for _ in 0..12_000 {
        full.advance_tick();
    }
    assert_eq!(full.wood(), full.wood_capacity());
    full.apply(Command::StartWave).expect("rally should start");
    let mut full_totals = Totals::default();
    while full.completed_waves() == 0 {
        tick(&mut full, &mut full_totals);
    }
    for _ in 0..3_000 {
        tick(&mut full, &mut full_totals);
    }
    let waiting: u32 = entities(&full, EntityKind::Loot)
        .iter()
        .map(|drop| drop.stored_wood)
        .sum();
    assert_eq!(waiting + full_totals.recovered, full_totals.dropped);

    for _ in 0..400 {
        tick(&mut state, &mut totals);
    }
    assert_eq!(totals.recovered, dropped);
}

#[test]
fn a_raider_with_room_left_visits_the_next_store_before_it_flees() {
    let mut rules = raid_rules(30);
    rules.raids.base_wood_steal = 200;
    let mut state = GameState::with_rules(SEED, rules);
    let wood = state.wood();
    state.apply(Command::StartWave).expect("rally should start");
    let mut totals = Totals::default();
    while state.completed_waves() == 0 {
        tick(&mut state, &mut totals);
    }
    assert_eq!(totals.escaped, wood, "it takes only what is there");
    assert_eq!(state.wood(), 0);
    assert_eq!(
        state.town_health(),
        state.rules().buildings.town_hall.max_health
    );
}

#[test]
fn the_loot_loop_replays_to_the_same_checksum() {
    let run = || {
        let (mut state, mut totals) = guarded_raid(40);
        for _ in 0..300 {
            tick(&mut state, &mut totals);
        }
        state.checksum()
    };
    assert_eq!(run(), run());
}
