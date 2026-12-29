//! Siege artillery hits groups, but only with its crew inside, and the crew is
//! missing everywhere else.

use raid_defense_core::{
    Buildable, Command, EntityKind, EntitySnapshot, Event, GameError, GameRules, GameState,
    PersonState, RaiderArchetype, Roster, STANDARD_RULES, TowerArchetype, WaveGroupRules,
};

const SEED: u64 = 7;
const SIEGE: (i16, i16) = (8, 8);

fn entities(state: &GameState, kind: EntityKind) -> Vec<EntitySnapshot> {
    state
        .snapshot()
        .entities
        .into_iter()
        .filter(|entity| entity.kind == kind)
        .collect()
}

fn rules(people: u16, raiders: u16) -> GameRules {
    let mut rules = STANDARD_RULES;
    rules.cycle.automatic_raids = false;
    rules.economy.starting_wood = 400;
    rules.population.starting_people = people;
    rules.population.base_capacity = people;
    rules.roster = Roster::of(&Buildable::ALL);
    // Raiders enter one right after the other and stay close together.
    rules.raids.spawn_interval_ticks = 2;
    rules.raids.wave_plan.wave_count = 2;
    for wave in &mut rules.raids.wave_plan.waves[..2] {
        wave.group_count = 1;
        wave.groups[0] = WaveGroupRules {
            archetype: RaiderArchetype::Basic,
            count: raiders,
        };
    }
    rules
}

fn crew(size: u16) -> Command {
    Command::SetTowerCrew {
        x: SIEGE.0,
        z: SIEGE.1,
        crew: size,
    }
}

fn advance(state: &mut GameState, ticks: u32) {
    for _ in 0..ticks {
        state.advance_tick();
    }
}

fn siege_settlement(rules: GameRules) -> GameState {
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceTower {
            x: SIEGE.0,
            z: SIEGE.1,
            archetype: TowerArchetype::Siege,
        })
        .expect("tower should be accepted");
    assert_eq!(
        state.apply(crew(2)),
        Err(GameError::NoTower),
        "a building site has no crew"
    );
    while state.tower_count() == 0 {
        state.advance_tick();
        assert!(state.tick() < 5_000);
    }
    state
}

fn siege_tower(state: &GameState) -> EntitySnapshot {
    entities(state, EntityKind::Tower)[0]
}

/// Shots, kills and the largest number of raiders hurt in one tick.
fn raid(state: &mut GameState) -> (u32, u32, usize) {
    let wave = state.completed_waves() + 1;
    state.apply(Command::StartWave).expect("rally should start");
    let (mut fired, mut killed, mut most_hurt) = (0, 0, 0);
    while state.completed_waves() < wave {
        let before = entities(state, EntityKind::Raider);
        if let Event::TickAdvanced { shots, kills, .. } = state.advance_tick() {
            fired += u32::from(shots);
            killed += u32::from(kills);
        }
        let after = entities(state, EntityKind::Raider);
        let hurt = before
            .iter()
            .filter(|raider| {
                after
                    .iter()
                    .find(|other| other.id == raider.id)
                    .is_none_or(|other| other.health < raider.health)
            })
            .count();
        most_hurt = most_hurt.max(hurt);
        assert!(state.tick() < 50_000, "the raid must end");
    }
    (fired, killed, most_hurt)
}

#[test]
fn without_its_crew_the_tower_never_fires() {
    let mut empty = siege_settlement(rules(4, 12));
    assert_eq!(raid(&mut empty).0, 0);

    // One of two is not enough.
    let mut half = siege_settlement(rules(4, 12));
    half.apply(crew(1)).expect("order should be accepted");
    advance(&mut half, 200);
    assert_eq!(siege_tower(&half).crew_present, 1);
    assert_eq!(raid(&mut half).0, 0);
}

#[test]
fn a_crewed_tower_hits_several_raiders_at_once() {
    let mut state = siege_settlement(rules(4, 12));
    state.apply(crew(2)).expect("order should be accepted");
    assert_eq!(siege_tower(&state).crew_assigned, 2);
    assert_eq!(
        siege_tower(&state).crew_present,
        0,
        "nobody is there before they have walked there"
    );
    advance(&mut state, 200);
    assert_eq!(siege_tower(&state).crew_present, 2);
    let (shots, kills, most_hurt) = raid(&mut state);
    assert!(shots > 0);
    assert!(kills > 0);
    assert!(most_hurt >= 2, "one shell must hurt a group: {most_hurt}");
    let crew = entities(&state, EntityKind::Person)
        .into_iter()
        .filter(|person| person.person_state == Some(PersonState::AtPost))
        .collect::<Vec<_>>();
    assert_eq!(crew.len(), 2, "the crew stays at its post overnight");
    for person in crew {
        assert_eq!((person.cell.x, person.cell.z), SIEGE);
    }
}

#[test]
fn the_crew_is_missing_in_the_economy_until_it_is_released() {
    let gathered = |crew_size: u16| {
        let mut state = siege_settlement(rules(3, 2));
        state
            .apply(Command::PlaceSawmill { x: 1, z: 1 })
            .expect("sawmill should be accepted");
        if crew_size > 0 {
            state
                .apply(crew(crew_size))
                .expect("order should be accepted");
        }
        let mut wood = 0;
        for _ in 0..1_500 {
            if let Event::TickAdvanced { wood_produced, .. } = state.advance_tick() {
                wood += u32::from(wood_produced);
            }
        }
        (wood, state)
    };
    let (all_hands, _) = gathered(0);
    let (short_handed, mut state) = gathered(2);
    assert!(
        short_handed * 2 < all_hands,
        "{short_handed} with a crew, {all_hands} without"
    );
    assert_eq!(state.people_count(), 3, "nobody is created or lost");

    state.apply(crew(0)).expect("the crew can be released");
    advance(&mut state, 200);
    assert_eq!(siege_tower(&state).crew_assigned, 0);
    assert!(
        entities(&state, EntityKind::Person)
            .iter()
            .all(|person| person.person_state != Some(PersonState::AtPost)),
        "released people go back to work"
    );
    assert_eq!(raid(&mut state).0, 0);
}

#[test]
fn a_late_crew_walks_on_during_the_raid_and_fires_once_inside() {
    let mut rules = rules(4, 12);
    rules.cycle.raid_rally_ticks = 1;
    rules.population.speed_milli = 60;
    rules.raids.basic.speed_milli = 60;
    let mut state = siege_settlement(rules);
    state.apply(crew(2)).expect("order should be accepted");
    state.apply(Command::StartWave).expect("rally should start");
    state.advance_tick();
    assert!(state.is_night());
    assert_eq!(siege_tower(&state).crew_present, 0);
    let mut shots_before_arrival = 0;
    while siege_tower(&state).crew_present < 2 {
        if let Event::TickAdvanced { shots, .. } = state.advance_tick() {
            shots_before_arrival += shots;
        }
        assert!(state.is_night(), "they must arrive during the raid");
    }
    assert_eq!(shots_before_arrival, 0);
    let mut shots_after = 0;
    while state.is_night() {
        if let Event::TickAdvanced { shots, .. } = state.advance_tick() {
            shots_after += shots;
        }
    }
    assert!(shots_after > 0);
}

#[test]
fn illegal_orders_change_nothing() {
    let mut state = siege_settlement(rules(1, 4));
    state
        .apply(Command::PlaceTower {
            x: 12,
            z: 12,
            archetype: TowerArchetype::Arrow,
        })
        .expect("tower should be accepted");
    while state.tower_count() < 2 {
        state.advance_tick();
    }
    let before = state.checksum();
    for (command, error) in [
        (crew(2), GameError::NoFreeWorker),
        (crew(3), GameError::CrewTooLarge),
        (
            Command::SetTowerCrew {
                x: 12,
                z: 12,
                crew: 1,
            },
            GameError::NoCrewNeeded,
        ),
        (
            Command::SetTowerCrew {
                x: 2,
                z: 2,
                crew: 1,
            },
            GameError::NoTower,
        ),
    ] {
        assert_eq!(state.apply(command), Err(error));
        assert_eq!(state.checksum(), before);
    }
    state.apply(Command::StartWave).expect("rally should start");
    while !state.is_night() {
        state.advance_tick();
    }
    assert_eq!(state.apply(crew(1)), Err(GameError::RaidRunning));
}

#[test]
fn one_person_cannot_staff_two_towers_and_the_run_replays() {
    let run = || {
        let mut state = siege_settlement(rules(3, 8));
        state
            .apply(Command::PlaceTower {
                x: 12,
                z: 12,
                archetype: TowerArchetype::Siege,
            })
            .expect("tower should be accepted");
        while state.tower_count() < 2 {
            state.advance_tick();
        }
        // Everyone finishes their delivery first: loaded people take no duty.
        advance(&mut state, 60);
        state.apply(crew(2)).expect("order should be accepted");
        let second = |crew: u16| Command::SetTowerCrew { x: 12, z: 12, crew };
        assert_eq!(state.apply(second(2)), Err(GameError::NoFreeWorker));
        state
            .apply(second(1))
            .expect("the last free worker may go there");
        advance(&mut state, 200);
        let assigned: u16 = entities(&state, EntityKind::Tower)
            .iter()
            .map(|tower| tower.crew_assigned)
            .sum();
        assert_eq!(assigned, 3);
        raid(&mut state);
        state.checksum()
    };
    assert_eq!(run(), run());
}

/// Kills in one raid for about 180 wood in towers around the Town Hall.
fn kills_for_the_same_wood(archetype: TowerArchetype, raiders: u16) -> u32 {
    let mut rules = rules(8, raiders);
    rules.raids.spawn_interval_ticks = 1;
    let mut state = GameState::with_rules(SEED, rules);
    let mut budget = 180;
    let mut built = Vec::new();
    for (x, z) in [
        (8, 8),
        (12, 12),
        (12, 8),
        (8, 12),
        (10, 7),
        (13, 10),
        (10, 13),
        (7, 10),
    ] {
        let cost = rules.tower(archetype).build_cost;
        if cost <= budget && state.apply(Command::PlaceTower { x, z, archetype }).is_ok() {
            budget -= cost;
            built.push((x, z));
        }
    }
    while state.construction_site_count() > 0 {
        state.advance_tick();
    }
    advance(&mut state, 100);
    if archetype == TowerArchetype::Siege {
        for (x, z) in built {
            state
                .apply(Command::SetTowerCrew { x, z, crew: 2 })
                .expect("order should be accepted");
        }
    }
    advance(&mut state, 200);
    raid(&mut state).1
}

#[test]
fn siege_artillery_is_made_for_groups() {
    let kills = |archetype| kills_for_the_same_wood(archetype, 40);
    let (siege, arrow, cannon) = (
        kills(TowerArchetype::Siege),
        kills(TowerArchetype::Arrow),
        kills(TowerArchetype::Cannon),
    );
    assert!(
        siege * 2 > arrow * 3 && siege > cannon * 2,
        "siege {siege}, arrow {arrow}, cannon {cannon}"
    );
}
