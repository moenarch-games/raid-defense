//! Scenario raiders may be faster than one cell per tick.

use raid_defense_core::{
    CELL_SCALE, Command, EntityKind, Event, GRID_HEIGHT, GRID_WIDTH, GameState, STANDARD_RULES,
};

/// Ticks a single raider moves, its spawn tick included, until it reaches the settlement.
fn arrival_tick(speed_milli: u16) -> u32 {
    let mut rules = STANDARD_RULES;
    rules.raids.speed_milli = speed_milli;
    rules.raids.raiders_per_wave = 1;
    let mut state = GameState::with_rules(7, rules);
    state.apply(Command::StartWave).expect("wave should start");
    // The raider spawns, and first moves, on the last rally tick.
    for _ in 1..rules.cycle.raid_rally_ticks {
        state.advance_tick();
    }
    for tick in 1..200 {
        for raider in state
            .snapshot()
            .entities
            .iter()
            .filter(|entity| entity.kind == EntityKind::Raider)
        {
            assert!(
                (0..i32::from(GRID_WIDTH) * CELL_SCALE).contains(&raider.x_milli)
                    && (0..i32::from(GRID_HEIGHT) * CELL_SCALE).contains(&raider.z_milli),
                "speed {speed_milli} put a raider outside the map at {},{}",
                raider.x_milli,
                raider.z_milli
            );
            let offset = (raider.x_milli - raider.cell.center_x_milli()).abs()
                + (raider.z_milli - raider.cell.center_z_milli()).abs();
            assert!(
                offset < CELL_SCALE,
                "speed {speed_milli} drew a raider {offset} milli-cells away from its cell"
            );
        }
        if let Event::TickAdvanced { wood_stolen, .. } = state.advance_tick()
            && wood_stolen > 0
        {
            return tick;
        }
    }
    panic!("speed {speed_milli} raider never arrived");
}

#[test]
fn raiders_faster_than_one_cell_per_tick_stay_on_their_route() {
    let one_cell = arrival_tick(1_000);
    for speed in [1_500, 2_500, 4_000, u16::MAX] {
        let expected = (one_cell * 1_000).div_ceil(u32::from(speed));
        let arrival = arrival_tick(speed);
        assert!(
            arrival.abs_diff(expected) <= 1,
            "speed {speed} arrived after {arrival} ticks, expected about {expected}"
        );
    }
}
