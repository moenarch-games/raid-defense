//! Looting damages Storage Houses. Workers repair damage by day with real wood,
//! in the order the player sets.

use raid_defense_core::{
    Command, EntityKind, EntitySnapshot, Event, GameError, GameRules, GameState, PersonState,
    RaiderArchetype, RepairPriority, STANDARD_RULES, TowerArchetype, WaveGroupRules,
};

const SEED: u64 = 7;
const STORE: (i16, i16) = (10, 4);

fn entities(state: &GameState, kind: EntityKind) -> Vec<EntitySnapshot> {
    state
        .snapshot()
        .entities
        .into_iter()
        .filter(|entity| entity.kind == kind)
        .collect()
}

fn store(state: &GameState) -> Option<EntitySnapshot> {
    entities(state, EntityKind::StorageHouse).into_iter().next()
}

fn wood_in_world(state: &GameState) -> u32 {
    state
        .snapshot()
        .entities
        .iter()
        .map(|entity| entity.stored_wood + u32::from(entity.cargo_wood))
        .sum()
}

fn rules() -> GameRules {
    let mut rules = STANDARD_RULES;
    rules.cycle.automatic_raids = false;
    rules.economy.starting_wood = 400;
    rules.economy.town_wood_capacity = 400;
    rules.raids.wave_plan.wave_count = 2;
    for wave in 0..2 {
        rules.raids.wave_plan.waves[wave].group_count = 1;
        rules.raids.wave_plan.waves[wave].groups[0] = WaveGroupRules {
            archetype: RaiderArchetype::Advanced,
            count: 4,
        };
    }
    rules
}

/// A settlement whose northern Storage House holds wood, one tick before night.
fn stocked_settlement(rules: GameRules) -> GameState {
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceStorageHouse {
            x: STORE.0,
            z: STORE.1,
        })
        .expect("storage house should be accepted");
    state
        .apply(Command::PlaceSawmill { x: 11, z: 3 })
        .expect("sawmill should be accepted");
    while store(&state).is_none_or(|store| store.stored_wood < 120) {
        state.advance_tick();
        assert!(state.tick() < 20_000, "the store must fill up");
    }
    state
}

fn run_raid(state: &mut GameState) {
    let wave = state.completed_waves() + 1;
    state.apply(Command::StartWave).expect("rally should start");
    while state.completed_waves() < wave {
        state.advance_tick();
    }
}

#[test]
fn looting_damages_a_store_and_workers_repair_it_by_day() {
    let mut state = stocked_settlement(rules());
    run_raid(&mut state);
    let damaged = store(&state).expect("the store must survive");
    assert!(damaged.health < damaged.max_health, "{damaged:?}");
    assert_eq!(
        state.town_health(),
        state.rules().buildings.town_hall.max_health
    );

    let missing = damaged.max_health - damaged.health;
    let mut repaired = 0;
    let mut used = 0;
    let mut worked = false;
    let mut last = damaged.health;
    let before = wood_in_world(&state);
    for _ in 0..600 {
        if let Event::TickAdvanced {
            health_repaired,
            wood_used_for_repairs,
            ..
        } = state.advance_tick()
        {
            repaired += health_repaired;
            used += wood_used_for_repairs;
        }
        let health = store(&state).expect("store").health;
        assert!(
            health - last <= state.rules().repairs.health_per_wood,
            "repairs must progress step by step"
        );
        last = health;
        worked |= entities(&state, EntityKind::Person)
            .iter()
            .any(|person| person.person_state == Some(PersonState::Repairing));
    }
    assert!(worked, "someone must work on the building");
    assert_eq!(repaired, missing);
    assert_eq!(last, damaged.max_health);
    assert_eq!(
        u32::from(used),
        u32::from(missing).div_ceil(u32::from(state.rules().repairs.health_per_wood))
    );
    assert_eq!(wood_in_world(&state) + u32::from(used), before);

    // The repaired health is what the next raid meets.
    run_raid(&mut state);
    assert!(store(&state).is_some());
}

#[test]
fn a_destroyed_store_leaves_its_wood_behind_and_is_not_repaired() {
    let mut rules = rules();
    rules.raids.loot_damage_percent = 1_000;
    let mut state = stocked_settlement(rules);
    let before = wood_in_world(&state);
    let mut destroyed = 0;
    let mut escaped = 0;
    state.apply(Command::StartWave).expect("rally should start");
    while state.completed_waves() == 0 {
        if let Event::TickAdvanced {
            buildings_destroyed,
            wood_escaped,
            ..
        } = state.advance_tick()
        {
            destroyed += buildings_destroyed;
            escaped += u32::from(wood_escaped);
        }
    }
    assert_eq!(destroyed, 1);
    assert!(store(&state).is_none());
    assert_eq!(wood_in_world(&state) + escaped, before);
    assert!(!entities(&state, EntityKind::Loot).is_empty());
    for _ in 0..1_500 {
        state.advance_tick();
    }
    assert!(
        store(&state).is_none(),
        "destroyed buildings stay destroyed"
    );
    assert!(
        entities(&state, EntityKind::Loot).is_empty(),
        "workers must bring the wood back"
    );
}

#[test]
fn the_priority_decides_between_repairs_and_construction() {
    let first_job = |priority: RepairPriority| {
        let mut state = stocked_settlement(rules());
        run_raid(&mut state);
        state
            .apply(Command::SetRepairPriority {
                x: STORE.0,
                z: STORE.1,
                priority,
            })
            .expect("priority should be accepted");
        state
            .apply(Command::PlaceTower {
                x: 8,
                z: 12,
                archetype: TowerArchetype::Cannon,
            })
            .expect("tower should be accepted");
        let site = entities(&state, EntityKind::Tower)[0].id;
        let store = store(&state).expect("store").id;
        for _ in 0..600 {
            state.advance_tick();
            for person in entities(&state, EntityKind::Person) {
                match person.person_state {
                    Some(PersonState::ToConstructionStorage)
                        if person.person_target_entity == Some(site) =>
                    {
                        return "build";
                    }
                    Some(PersonState::ToRepairStorage)
                        if person.person_target_entity == Some(store) =>
                    {
                        return "repair";
                    }
                    _ => {}
                }
            }
        }
        "nothing"
    };
    assert_eq!(first_job(RepairPriority::High), "repair");
    assert_eq!(first_job(RepairPriority::Normal), "build");
    assert_eq!(first_job(RepairPriority::Low), "build");
}

#[test]
fn repairs_wait_for_wood_and_stop_during_a_raid() {
    let mut state = stocked_settlement(rules());
    run_raid(&mut state);
    let damaged = store(&state).expect("store");
    // The next raid is called at once: no repair during rally or night.
    state.apply(Command::StartWave).expect("rally should start");
    while !state.is_night() {
        state.advance_tick();
    }
    let at_dusk = store(&state).expect("store").health;
    assert_eq!(at_dusk, damaged.health);
    for person in entities(&state, EntityKind::Person) {
        assert!(!matches!(
            person.person_state,
            Some(PersonState::Repairing | PersonState::ToRepairSite | PersonState::ToRepairStorage)
        ));
    }

    // Without any stored wood the damage stays.
    let mut poor = rules();
    poor.economy.starting_wood = 90;
    poor.raids.advanced.wood_steal = 10_000;
    let mut state = GameState::with_rules(SEED, poor);
    state
        .apply(Command::PlaceStorageHouse {
            x: STORE.0,
            z: STORE.1,
        })
        .expect("storage house should be accepted");
    run_raid(&mut state);
    assert_eq!(state.wood(), 0);
    run_raid(&mut state);
    let hurt = state.town_health();
    assert!(hurt < poor.buildings.town_hall.max_health);
    for _ in 0..500 {
        state.advance_tick();
    }
    assert_eq!(state.town_health(), hurt);
}

#[test]
fn priority_commands_are_validated_and_replayed() {
    let mut state = stocked_settlement(rules());
    let before = state.checksum();
    assert_eq!(
        state.apply(Command::SetRepairPriority {
            x: 0,
            z: 0,
            priority: RepairPriority::High
        }),
        Err(GameError::NoBuilding)
    );
    assert_eq!(state.checksum(), before);
    state
        .apply(Command::SetRepairPriority {
            x: 10,
            z: 10,
            priority: RepairPriority::High,
        })
        .expect("the Town Hall can be repaired, too");
    assert_ne!(state.checksum(), before, "the priority is game state");

    let run = || {
        let mut state = stocked_settlement(rules());
        run_raid(&mut state);
        for _ in 0..300 {
            state.advance_tick();
        }
        state.checksum()
    };
    assert_eq!(run(), run());
}
