//! The precision tower: made for armored elites and bosses, and only as good as
//! the ammunition that workers make and carry to it.

use raid_defense_core::{
    Buildable, Command, EntityKind, EntitySnapshot, Event, GameError, GameRules, GameState,
    PersonState, RaiderArchetype, Roster, STANDARD_RULES, TowerArchetype, WaveGroupRules,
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

fn rules(archetype: RaiderArchetype, count: u16) -> GameRules {
    let mut rules = STANDARD_RULES;
    rules.cycle.automatic_raids = false;
    rules.economy.starting_wood = 500;
    rules.roster = Roster::of(&Buildable::ALL);
    rules.raids.wave_plan.wave_count = 2;
    for wave in 0..2 {
        rules.raids.wave_plan.waves[wave].group_count = 1;
        rules.raids.wave_plan.waves[wave].groups[0] = WaveGroupRules { archetype, count };
    }
    rules
}

fn tower(x: i16, z: i16, archetype: TowerArchetype) -> Command {
    Command::PlaceTower { x, z, archetype }
}

#[derive(Debug, Default)]
struct Ledger {
    made: u32,
    shots: u32,
    wood_used: u32,
}

fn ammunition_in_world(state: &GameState) -> u32 {
    state
        .snapshot()
        .entities
        .iter()
        .map(|entity| u32::from(entity.ammunition) + u32::from(entity.cargo_ammunition))
        .sum()
}

/// Advance a game in which only precision towers shoot, and check that every
/// round of ammunition was made from wood and is used exactly once.
fn tick(state: &mut GameState, ledger: &mut Ledger) {
    if let Event::TickAdvanced {
        shots,
        ammunition_made,
        ..
    } = state.advance_tick()
    {
        ledger.made += u32::from(ammunition_made);
        ledger.shots += u32::from(shots);
    }
    let workshop = state.rules().buildings.workshop;
    ledger.wood_used =
        ledger.made / u32::from(workshop.ammunition_per_batch) * workshop.wood_per_batch;
    assert_eq!(
        ammunition_in_world(state) + ledger.shots,
        ledger.made,
        "tick {}: {ledger:?}",
        state.tick()
    );
}

fn supplied_settlement(rules: GameRules) -> (GameState, Ledger) {
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceWorkshop { x: 8, z: 12 })
        .expect("workshop should be accepted");
    for (x, z) in [(8, 8), (12, 12)] {
        state
            .apply(tower(x, z, TowerArchetype::Precision))
            .expect("tower should be accepted");
    }
    let mut ledger = Ledger::default();
    let full = |state: &GameState| {
        let towers = entities(state, EntityKind::Tower);
        towers
            .iter()
            .all(|tower| tower.tower_level > 0 && tower.ammunition == tower.ammunition_capacity)
    };
    while !full(&state) {
        tick(&mut state, &mut ledger);
        assert!(state.tick() < 10_000, "workers must fill both magazines");
    }
    (state, ledger)
}

#[test]
fn workers_make_ammunition_from_wood_and_carry_it_to_each_tower() {
    let mut state = GameState::with_rules(SEED, rules(RaiderArchetype::Elite, 2));
    state
        .apply(Command::PlaceWorkshop { x: 8, z: 12 })
        .expect("workshop should be accepted");
    state
        .apply(tower(8, 8, TowerArchetype::Precision))
        .expect("tower should be accepted");
    let mut ledger = Ledger::default();
    let mut seen = Vec::new();
    let mut previous = 0;
    for _ in 0..3_000 {
        let carried = entities(&state, EntityKind::Person)
            .iter()
            .map(|person| person.cargo_ammunition)
            .max()
            .unwrap_or(0);
        tick(&mut state, &mut ledger);
        let magazine = entities(&state, EntityKind::Tower)[0].ammunition;
        assert!(
            magazine - previous <= carried,
            "a magazine only grows by what someone carried to it"
        );
        previous = magazine;
        for person in entities(&state, EntityKind::Person) {
            assert!(
                person.cargo_ammunition <= state.rules().buildings.workshop.ammunition_per_trip
            );
            if let Some(job) = person.person_state
                && !seen.contains(&job)
            {
                seen.push(job);
            }
        }
    }
    for job in [
        PersonState::ToSupplySite,
        PersonState::Crafting,
        PersonState::ToAmmunitionPickup,
        PersonState::ToAmmunitionDelivery,
    ] {
        assert!(seen.contains(&job), "{job:?} never happened");
    }
    let tower = entities(&state, EntityKind::Tower)[0];
    assert_eq!(tower.ammunition, tower.ammunition_capacity);
    let workshop = entities(&state, EntityKind::Workshop)[0];
    assert_eq!(
        workshop.ammunition, workshop.ammunition_capacity,
        "work stops once everything is full"
    );
    // Wood is accounted for: price, tower, batches, and what the workshop holds.
    let rules = state.rules();
    let spent = rules.buildings.workshop.wood_cost + rules.towers.precision.build_cost;
    let carried: u32 = entities(&state, EntityKind::Person)
        .iter()
        .map(|person| u32::from(person.cargo_wood))
        .sum();
    assert_eq!(
        state.wood() + carried + workshop.stored_wood + ledger.wood_used + spent,
        rules.economy.starting_wood
    );
}

#[test]
fn an_empty_tower_is_silent_and_fires_again_once_supplied() {
    let mut rules = rules(RaiderArchetype::Boss, 1);
    rules.towers.precision.ammunition_capacity = 2;
    let (mut state, mut ledger) = supplied_settlement(rules);
    state.apply(Command::StartWave).expect("rally should start");
    while state.completed_waves() == 0 {
        let before = ledger.shots;
        let empty = entities(&state, EntityKind::Tower)
            .iter()
            .all(|tower| tower.ammunition == 0);
        tick(&mut state, &mut ledger);
        assert!(
            !empty || ledger.shots == before,
            "no shot without ammunition"
        );
        assert!(state.tick() < 30_000, "the raid must end");
    }
    assert_eq!(
        ledger.shots, 4,
        "both magazines must run dry and stay silent"
    );

    for _ in 0..3_000 {
        tick(&mut state, &mut ledger);
    }
    state.apply(Command::StartWave).expect("rally should start");
    while state.completed_waves() < 2 {
        tick(&mut state, &mut ledger);
    }
    assert_eq!(ledger.shots, 8, "the supplied towers fire again");
}

/// Kills of one heavy wave for the same wood in towers.
fn heavy_kills(archetype: TowerArchetype, supplied: bool) -> u32 {
    let mut state = GameState::with_rules(SEED, rules(RaiderArchetype::Elite, 6));
    if supplied {
        state
            .apply(Command::PlaceWorkshop { x: 8, z: 12 })
            .expect("workshop should be accepted");
    }
    let mut budget = 210;
    for (x, z) in [
        (8, 8),
        (12, 12),
        (12, 8),
        (10, 7),
        (13, 10),
        (10, 13),
        (7, 10),
        (7, 7),
    ] {
        let cost = state.rules().tower(archetype).build_cost;
        if budget < cost {
            break;
        }
        if state.apply(tower(x, z, archetype)).is_ok() {
            budget -= cost;
        }
    }
    for _ in 0..4_000 {
        state.advance_tick();
    }
    state.apply(Command::StartWave).expect("rally should start");
    let mut killed = 0;
    while state.completed_waves() == 0 {
        if let Event::TickAdvanced { kills, .. } = state.advance_tick() {
            killed += u32::from(kills);
        }
    }
    killed
}

#[test]
fn only_supplied_precision_towers_stop_armored_elites() {
    let arrow = heavy_kills(TowerArchetype::Arrow, false);
    let cannon = heavy_kills(TowerArchetype::Cannon, false);
    let empty = heavy_kills(TowerArchetype::Precision, false);
    let precision = heavy_kills(TowerArchetype::Precision, true);
    assert_eq!(empty, 0, "without ammunition the tower is a decoration");
    assert!(
        precision > cannon && precision > arrow,
        "precision {precision}, cannon {cannon}, arrow {arrow}"
    );
}

#[test]
fn a_precision_tower_aims_at_the_heaviest_raider_in_range() {
    let mut rules = rules(RaiderArchetype::Basic, 1);
    rules.raids.spawn_interval_ticks = 1;
    rules.raids.wave_plan.waves[0].group_count = 2;
    rules.raids.wave_plan.waves[0].groups[0].count = 8;
    rules.raids.wave_plan.waves[0].groups[1] = WaveGroupRules {
        archetype: RaiderArchetype::Boss,
        count: 1,
    };
    rules.raids.basic.speed_milli = rules.raids.boss.speed_milli;
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceWorkshop { x: 8, z: 12 })
        .expect("workshop should be accepted");
    state
        .apply(tower(8, 8, TowerArchetype::Precision))
        .expect("tower should be accepted");
    for _ in 0..3_000 {
        state.advance_tick();
    }
    state.apply(Command::StartWave).expect("rally should start");
    let mut choices = 0;
    while state.completed_waves() == 0 {
        let tower = entities(&state, EntityKind::Tower)[0];
        let raiders = entities(&state, EntityKind::Raider);
        let known: Vec<u32> = entities(&state, EntityKind::Projectile)
            .iter()
            .map(|shot| shot.id)
            .collect();
        let in_range = |raider: &EntitySnapshot| {
            let dx = i64::from(raider.x_milli - tower.x_milli);
            let dz = i64::from(raider.z_milli - tower.z_milli);
            dx * dx + dz * dz <= i64::from(tower.attack_range_milli).pow(2)
        };
        let is_boss =
            |raider: &&EntitySnapshot| raider.raider_archetype == Some(RaiderArchetype::Boss);
        let boss = raiders
            .iter()
            .find(|raider| is_boss(raider) && in_range(raider));
        let others = raiders
            .iter()
            .any(|raider| !is_boss(&raider) && in_range(raider));
        state.advance_tick();
        for shot in entities(&state, EntityKind::Projectile) {
            if let Some(boss) = boss
                && others
                && !known.contains(&shot.id)
            {
                assert_eq!(shot.projectile_target, Some(boss.id));
                choices += 1;
            }
        }
    }
    assert!(
        choices > 0,
        "boss and light raiders must be in range together"
    );
}

#[test]
fn the_scenario_decides_what_can_be_built() {
    let mut standard = GameState::with_rules(SEED, STANDARD_RULES);
    let before = standard.checksum();
    for command in [
        Command::PlaceWorkshop { x: 8, z: 12 },
        tower(8, 8, TowerArchetype::Precision),
    ] {
        assert_eq!(standard.apply(command), Err(GameError::NotInScenario));
    }
    assert_eq!(standard.checksum(), before);

    let mut rules = rules(RaiderArchetype::Elite, 1);
    rules.towers.precision.unlock_completed_waves = 1;
    let mut state = GameState::with_rules(SEED, rules);
    assert_eq!(
        state.apply(tower(8, 8, TowerArchetype::Precision)),
        Err(GameError::TowerLocked)
    );
    let mut other = rules;
    other.roster = STANDARD_RULES.roster;
    assert_ne!(rules.fingerprint(), other.fingerprint());
}

#[test]
fn the_ammunition_chain_replays_through_a_raid() {
    let run = || {
        let (mut state, mut ledger) = supplied_settlement(rules(RaiderArchetype::Elite, 6));
        state.apply(Command::StartWave).expect("rally should start");
        while state.completed_waves() == 0 {
            tick(&mut state, &mut ledger);
        }
        for _ in 0..500 {
            tick(&mut state, &mut ledger);
        }
        state.checksum()
    };
    assert_eq!(run(), run());
}
