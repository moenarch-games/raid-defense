//! Winning a scenario, going on afterwards, optional objectives, and maps with a
//! shape of their own.

use raid_defense_core::{
    Cell, Command, EntityKind, Event, FrontierSide, GameError, GameRules, GameState,
    ObjectiveRules, ObjectiveStatus, RaiderArchetype, RulesError, STANDARD_RULES, TowerArchetype,
    WaveGroupRules,
};

const SEED: u64 = 7;

fn rules() -> GameRules {
    let mut rules = STANDARD_RULES;
    rules.cycle.automatic_raids = false;
    rules.economy.starting_wood = 400;
    rules.raids.wave_plan.wave_count = 2;
    for wave in &mut rules.raids.wave_plan.waves[..2] {
        wave.group_count = 1;
        wave.groups[0] = WaveGroupRules {
            archetype: RaiderArchetype::Basic,
            count: 10,
        };
    }
    rules
}

fn with_objectives(objectives: &[ObjectiveRules]) -> GameRules {
    let mut rules = rules();
    rules.objectives.objective_count = u8::try_from(objectives.len()).unwrap();
    rules.objectives.objectives[..objectives.len()].copy_from_slice(objectives);
    rules
}

fn raid(state: &mut GameState) -> u32 {
    let wave = state.completed_waves() + 1;
    state.apply(Command::StartWave).expect("rally should start");
    let mut most = 0;
    while state.completed_waves() < wave && state.town_health() > 0 {
        state.advance_tick();
        most = most.max(u32::try_from(state.raider_count()).unwrap());
        assert!(state.tick() < 100_000, "the raid must end");
    }
    most
}

fn statuses(state: &GameState) -> Vec<ObjectiveStatus> {
    state
        .objectives()
        .iter()
        .map(|objective| objective.status)
        .collect()
}

#[test]
fn the_last_raid_wins_and_endless_raids_are_a_choice() {
    let mut state = GameState::with_rules(SEED, rules());
    assert_eq!(state.snapshot().scenario_waves, 2);
    assert_eq!(
        state.apply(Command::ContinueEndless),
        Err(GameError::NothingToContinue)
    );
    raid(&mut state);
    assert!(!state.is_won());
    raid(&mut state);
    assert!(state.is_won());
    assert_eq!(
        state.apply(Command::StartWave),
        Err(GameError::ScenarioComplete)
    );
    assert!(state.announced_raiders().is_empty());

    state
        .apply(Command::ContinueEndless)
        .expect("a won game may go on");
    assert_eq!(
        state.apply(Command::ContinueEndless),
        Err(GameError::NothingToContinue)
    );
    // Each raid past the end is a fifth of the last one larger, and tougher.
    assert_eq!(state.announced_raiders()[0].count, 12);
    state.apply(Command::StartWave).expect("rally should start");
    while !state.is_night() {
        state.advance_tick();
    }
    let raider = state
        .snapshot()
        .entities
        .into_iter()
        .find(|entity| entity.kind == EntityKind::Raider)
        .expect("a raider");
    assert_eq!(raider.max_health, 33);
    while state.completed_waves() < 3 && state.town_health() > 0 {
        state.advance_tick();
    }
    assert_eq!(state.announced_raiders()[0].count, 14);
}

#[test]
fn losing_later_does_not_take_the_victory_back() {
    let mut state = GameState::with_rules(
        SEED,
        with_objectives(&[ObjectiveRules::KeepTownHall { percent: 100 }]),
    );
    raid(&mut state);
    raid(&mut state);
    assert!(state.is_won());
    assert_eq!(statuses(&state), [ObjectiveStatus::Achieved]);
    state
        .apply(Command::ContinueEndless)
        .expect("a won game may go on");
    while state.town_health() > 0 {
        raid(&mut state);
    }
    assert!(state.is_won());
    assert_eq!(statuses(&state), [ObjectiveStatus::Achieved]);
}

#[test]
fn a_fallen_town_hall_is_no_victory() {
    let mut rules = rules();
    rules.economy.starting_wood = 0;
    rules.raids.basic.damage = 1_000;
    let mut state = GameState::with_rules(SEED, rules);
    raid(&mut state);
    assert_eq!(state.town_health(), 0);
    assert!(!state.is_won());
    assert_eq!(
        state.apply(Command::ContinueEndless),
        Err(GameError::GameOver)
    );
}

#[test]
fn objectives_follow_the_game_and_never_decide_it() {
    let mut state = GameState::with_rules(
        SEED,
        with_objectives(&[
            ObjectiveRules::StoreWood { amount: 450 },
            ObjectiveRules::LoseAtMost { amount: 20 },
            ObjectiveRules::KeepTownHall { percent: 50 },
        ]),
    );
    assert_eq!(statuses(&state), [ObjectiveStatus::Open; 3]);
    raid(&mut state);
    // Undefended, raiders carry off far more than twenty wood.
    assert_eq!(
        statuses(&state),
        [
            ObjectiveStatus::Open,
            ObjectiveStatus::Failed,
            ObjectiveStatus::Open
        ]
    );
    raid(&mut state);
    assert!(state.is_won(), "the scenario is won all the same");
    assert_eq!(
        statuses(&state),
        [
            ObjectiveStatus::Failed,
            ObjectiveStatus::Failed,
            ObjectiveStatus::Achieved
        ]
    );

    // Stored once is stored: spending the wood later does not matter.
    let mut rich = with_objectives(&[ObjectiveRules::StoreWood { amount: 400 }]);
    rich.economy.starting_wood = 400;
    let mut state = GameState::with_rules(SEED, rich);
    state
        .apply(Command::PlaceStorageHouse { x: 5, z: 5 })
        .expect("storage house should be accepted");
    state.advance_tick();
    assert!(state.wood() < 400);
    assert_eq!(statuses(&state), [ObjectiveStatus::Achieved]);
}

#[test]
fn impossible_objectives_are_refused() {
    for objective in [
        ObjectiveRules::StoreWood { amount: 0 },
        ObjectiveRules::KeepTownHall { percent: 101 },
        ObjectiveRules::HoldRegions { count: 1 },
    ] {
        assert_eq!(
            with_objectives(&[objective]).validate(),
            Err(RulesError::InvalidObjectives),
            "{objective:?}"
        );
    }
    let mut frontier = with_objectives(&[ObjectiveRules::HoldRegions { count: 1 }]);
    frontier.frontier.region_count = 1;
    frontier.frontier.regions[0].side = FrontierSide::East;
    assert_eq!(frontier.validate(), Ok(()));
    assert_ne!(frontier.fingerprint(), rules().fingerprint());
}

/// Two walls of rock that leave one way in from the north and one from the
/// south.
fn pass_rules() -> GameRules {
    let mut rules = rules();
    rules.map.gates = [true, false, true, false];
    let mut count = 0;
    for z in [6, 14] {
        for x in 0..21 {
            let gap = if z == 6 { 4 } else { 16 };
            if x != gap && x != gap + 1 {
                rules.map.landmarks[count] = Cell::new(x, z);
                count += 1;
            }
        }
    }
    rules.map.landmark_count = u8::try_from(count).unwrap();
    rules
}

#[test]
fn rocks_and_gates_give_a_map_its_shape_for_every_seed() {
    let rules = pass_rules();
    let mut forests = Vec::new();
    for seed in 0..12 {
        let mut state = GameState::with_rules(seed, rules);
        let snapshot = state.snapshot();
        assert_eq!(snapshot.entrances.len(), 2);
        let rocks = snapshot
            .entities
            .iter()
            .filter(|entity| entity.kind == EntityKind::Rock)
            .map(|rock| rock.cell)
            .collect::<Vec<_>>();
        assert_eq!(rocks.len(), usize::from(rules.map.landmark_count));
        forests.push(
            snapshot
                .entities
                .iter()
                .filter(|entity| entity.kind == EntityKind::Forest)
                .map(|forest| forest.cell)
                .collect::<Vec<_>>(),
        );
        assert_eq!(
            state.apply(Command::PlaceTower {
                x: rocks[0].x,
                z: rocks[0].z,
                archetype: TowerArchetype::Arrow
            }),
            Err(GameError::CellOccupied)
        );
        // Every raider from the north has to come through the gap.
        state.apply(Command::StartWave).expect("rally should start");
        let mut through_gap = false;
        while state.completed_waves() == 0 {
            if let Event::TickAdvanced { .. } = state.advance_tick() {
                for raider in state
                    .snapshot()
                    .entities
                    .iter()
                    .filter(|entity| entity.kind == EntityKind::Raider)
                {
                    assert!(!rocks.contains(&raider.cell), "nobody walks through rock");
                    through_gap |= raider.cell.z == 6;
                }
            }
        }
        assert!(through_gap);
    }
    forests.dedup();
    assert!(forests.len() > 1, "the seed still varies the forests");
}

#[test]
fn a_map_needs_a_way_in_from_every_gate() {
    let mut sealed = pass_rules();
    let count = usize::from(sealed.map.landmark_count);
    sealed.map.landmarks[count] = Cell::new(4, 6);
    sealed.map.landmarks[count + 1] = Cell::new(5, 6);
    sealed.map.landmark_count += 2;
    assert_eq!(sealed.validate(), Err(RulesError::InvalidMap));

    let mut no_gates = rules();
    no_gates.map.gates = [false; 4];
    assert_eq!(no_gates.validate(), Err(RulesError::InvalidMap));

    let mut on_town = rules();
    on_town.map.landmark_count = 1;
    on_town.map.landmarks[0] = Cell::new(10, 10);
    assert_eq!(on_town.validate(), Err(RulesError::InvalidMap));

    assert_ne!(pass_rules().fingerprint(), rules().fingerprint());
}

#[test]
fn a_won_and_continued_game_replays() {
    let run = || {
        let mut state = GameState::with_rules(
            SEED,
            with_objectives(&[ObjectiveRules::LoseAtMost { amount: 500 }]),
        );
        raid(&mut state);
        raid(&mut state);
        state
            .apply(Command::ContinueEndless)
            .expect("a won game may go on");
        raid(&mut state);
        state.checksum()
    };
    assert_eq!(run(), run());
}
