//! Every accepted tower site must stay reachable for the workers that build it.

use raid_defense_core::{Command, GameError, GameState, TowerArchetype};

fn tower(x: i16, z: i16) -> Command {
    Command::PlaceTower {
        x,
        z,
        archetype: TowerArchetype::Arrow,
    }
}

fn advance_until_towers(state: &mut GameState, towers: usize) {
    for _ in 0..500 {
        if state.tower_count() == towers {
            return;
        }
        state.advance_tick();
    }
    panic!(
        "expected {towers} finished towers, found {} with {} sites waiting",
        state.tower_count(),
        state.construction_site_count()
    );
}

#[test]
fn a_building_may_not_seal_an_unfinished_construction_site() {
    let mut state = GameState::new(7);
    state.apply(tower(0, 0)).expect("corner site is reachable");
    state
        .apply(tower(1, 0))
        .expect("the corner site is still reachable from the south");
    let before = state.checksum();
    assert_eq!(state.apply(tower(0, 1)), Err(GameError::PathBlocked));
    assert_eq!(state.checksum(), before);

    // Both sites are served, and the finished corner tower needs no further access.
    advance_until_towers(&mut state, 2);
    state
        .apply(tower(0, 1))
        .expect("a finished tower may be enclosed");
    advance_until_towers(&mut state, 3);
}

#[test]
fn a_tower_may_not_be_placed_where_no_worker_can_reach_it() {
    let mut state = GameState::new(7);
    state.apply(tower(1, 0)).expect("edge site is reachable");
    state.apply(tower(0, 1)).expect("edge site is reachable");
    assert_eq!(state.apply(tower(0, 0)), Err(GameError::PathBlocked));
    advance_until_towers(&mut state, 2);
}
