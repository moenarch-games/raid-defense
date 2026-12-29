//! Cues tell a viewer what to show. They match what really happened, and asking
//! for them changes nothing.

use raid_defense_core::{
    Command, EntityKind, Event, GameState, STANDARD_RULES, TickCue, TowerArchetype,
};

const SEED: u64 = 7;

fn settlement() -> GameState {
    let mut rules = STANDARD_RULES;
    rules.economy.starting_wood = 400;
    let mut state = GameState::with_rules(SEED, rules);
    state
        .apply(Command::PlaceSawmill { x: 5, z: 10 })
        .expect("sawmill should be accepted");
    for (x, z, archetype) in [
        (8, 8, TowerArchetype::Arrow),
        (12, 8, TowerArchetype::Cannon),
        (12, 12, TowerArchetype::Arrow),
        (8, 11, TowerArchetype::Cannon),
    ] {
        state
            .apply(Command::PlaceTower { x, z, archetype })
            .expect("tower should be accepted");
    }
    state
}

#[test]
fn cues_match_the_counted_harvests_and_impacts() {
    let mut state = settlement();
    let (mut harvests, mut arrows, mut cannons) = (0, 0, 0);
    while state.completed_waves() < 2 {
        let before = state.snapshot();
        let (event, cues) = state.advance_tick_with_cues();
        let Event::TickAdvanced {
            impacts,
            wood_produced,
            ..
        } = event
        else {
            panic!("a step reports a step");
        };
        let mut hits = 0;
        let mut cut = false;
        for cue in cues {
            match cue {
                TickCue::Harvest { at } => {
                    cut = true;
                    harvests += 1;
                    assert!(
                        before.entities.iter().any(|entity| {
                            entity.kind == EntityKind::Forest
                                && (entity.x_milli, entity.z_milli) == (at.x_milli, at.z_milli)
                        }),
                        "chips fly at a forest"
                    );
                }
                TickCue::Impact { archetype, at } => {
                    hits += 1;
                    match archetype {
                        TowerArchetype::Arrow => arrows += 1,
                        TowerArchetype::Cannon => cannons += 1,
                        other => panic!("no such tower stands here: {other:?}"),
                    }
                    // Projectiles move before raiders do, so the target still
                    // stands where the last step left it.
                    assert!(
                        before.entities.iter().any(|entity| {
                            entity.kind == EntityKind::Raider
                                && (entity.x_milli, entity.z_milli) == (at.x_milli, at.z_milli)
                        }),
                        "a shot hits at a raider"
                    );
                }
            }
        }
        assert_eq!(hits, impacts);
        assert_eq!(cut, wood_produced > 0);
    }
    assert!(harvests > 0 && arrows > 0 && cannons > 0);
}

#[test]
fn a_game_is_the_same_with_and_without_cues() {
    let mut shown = settlement();
    let mut hidden = settlement();
    for _ in 0..1_500 {
        assert_eq!(shown.advance_tick_with_cues().0, hidden.advance_tick());
    }
    assert_eq!(shown, hidden);
    assert_eq!(shown.checksum(), hidden.checksum());
}
