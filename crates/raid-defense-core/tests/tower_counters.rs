//! Tower types are good against different raiders, so the mix of towers has to
//! follow the mix of raiders.

use raid_defense_core::{
    ArmorClass, Command, Event, GameRules, GameState, RaiderArchetype, RulesError, STANDARD_RULES,
    TowerArchetype, WaveGroupRules,
};

const SEED: u64 = 7;

fn rules_with_wave(archetype: RaiderArchetype, count: u16) -> GameRules {
    let mut rules = STANDARD_RULES;
    rules.cycle.automatic_raids = false;
    rules.economy.starting_wood = 400;
    rules.raids.wave_plan.wave_count = 1;
    rules.raids.wave_plan.waves[0].group_count = 1;
    rules.raids.wave_plan.waves[0].groups[0] = WaveGroupRules { archetype, count };
    rules
}

/// Kills against one wave with towers of one type built from the same wood.
fn kills(archetype: RaiderArchetype, tower: TowerArchetype) -> u32 {
    let mut state = GameState::with_rules(SEED, rules_with_wave(archetype, 16));
    let budget = 90;
    let mut spent = 0;
    // Same places for both types, in a ring around the Town Hall.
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
        let cost = state.rules().tower(tower).build_cost;
        if spent + cost > budget {
            break;
        }
        if state
            .apply(Command::PlaceTower {
                x,
                z,
                archetype: tower,
            })
            .is_ok()
        {
            spent += cost;
        }
    }
    while state.construction_site_count() > 0 {
        state.advance_tick();
        assert!(state.tick() < 5_000, "towers must be finished");
    }
    state.apply(Command::StartWave).expect("rally should start");
    let mut killed = 0;
    while state.completed_waves() == 0 {
        if let Event::TickAdvanced { kills, .. } = state.advance_tick() {
            killed += u32::from(kills);
        }
        assert!(state.tick() < 20_000, "the raid must end");
    }
    killed
}

#[test]
fn each_raider_type_calls_for_a_different_tower() {
    let basic = (
        kills(RaiderArchetype::Basic, TowerArchetype::Arrow),
        kills(RaiderArchetype::Basic, TowerArchetype::Cannon),
    );
    let advanced = (
        kills(RaiderArchetype::Advanced, TowerArchetype::Arrow),
        kills(RaiderArchetype::Advanced, TowerArchetype::Cannon),
    );
    assert!(
        basic.0 > basic.1,
        "arrows must do better against light raiders: {basic:?}"
    );
    assert!(
        advanced.1 > advanced.0,
        "cannons must do better against armored raiders: {advanced:?}"
    );
}

#[test]
fn effectiveness_scales_damage_and_every_hit_hurts() {
    let arrow = STANDARD_RULES.towers.arrow.effectiveness;
    assert_eq!(arrow.damage_against(8, ArmorClass::Light), 8);
    assert_eq!(arrow.damage_against(8, ArmorClass::Armored), 4);
    assert_eq!(arrow.damage_against(1, ArmorClass::Armored), 1);
}

#[test]
fn effectiveness_and_armor_are_part_of_the_rules_identity() {
    let standard = STANDARD_RULES.fingerprint();
    let mut changed = STANDARD_RULES;
    changed.towers.cannon.effectiveness.armored_percent += 1;
    assert_ne!(standard, changed.fingerprint());
    let mut changed = STANDARD_RULES;
    changed.raids.basic.armor = ArmorClass::Armored;
    assert_ne!(standard, changed.fingerprint());
    let mut changed = STANDARD_RULES;
    changed.towers.arrow.effectiveness.light_percent = 0;
    assert_eq!(changed.validate(), Err(RulesError::ZeroDamageEffectiveness));
}
