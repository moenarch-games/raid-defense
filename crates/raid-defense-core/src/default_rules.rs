use crate::rules::{
    ArmorClass, Buildable, BuildingRules, CycleRules, DamageEffectiveness, EconomyRules, GameRules,
    GateRules, HouseRules, PopulationRules, RaidRules, RaiderArchetypeRules, RepairRules,
    RoadRules, Roster, SawmillRules, StorageHouseRules, Targeting, TowerArchetypeRules,
    TowerLevelRules, TowerRules, TownHallRules, WavePlanRules, WorkshopRules,
};

/// The standard Raid Defense balance profile.
///
/// Ordinary gameplay tuning belongs here. Simulation systems should consume
/// `GameRules` and must not grow their own balance constants or formulas.
pub const STANDARD_RULES: GameRules = GameRules {
    economy: EconomyRules {
        starting_wood: 120,
        town_wood_capacity: 500,
        forest_tile_count: 18,
        forest_tile_wood: 80,
        forest_regrowth_amount: 1,
        forest_regrowth_interval_ticks: 20,
        sawmill_output: 4,
        sawmill_interval_ticks: 10,
        sawmill_local_wood_capacity: 24,
        storage_house_wood_capacity: 160,
    },
    population: PopulationRules {
        starting_people: 2,
        base_capacity: 2,
        person_health: 20,
        carry_capacity: 8,
        speed_milli: 500,
    },
    buildings: BuildingRules {
        town_hall: TownHallRules { max_health: 250 },
        sawmill: SawmillRules {
            wood_cost: 40,
            max_health: 80,
        },
        storage_house: StorageHouseRules {
            wood_cost: 50,
            max_health: 110,
        },
        house: HouseRules {
            wood_cost: 60,
            max_health: 90,
            unlock_completed_waves: 10,
            population_capacity: 2,
            people_added: 2,
        },
        road: RoadRules {
            wood_cost: 2,
            speed_percent: 160,
        },
        gate: GateRules {
            wood_cost: 20,
            max_health: 120,
        },
        workshop: WorkshopRules {
            wood_cost: 50,
            max_health: 90,
            wood_capacity: 24,
            ammunition_capacity: 12,
            wood_per_batch: 4,
            ammunition_per_batch: 2,
            ticks_per_batch: 12,
            ammunition_per_trip: 4,
        },
    },
    towers: TowerRules {
        max_level: 3,
        max_health: 100,
        arrow: TowerArchetypeRules {
            build_cost: 25,
            effectiveness: DamageEffectiveness {
                light_percent: 100,
                armored_percent: 50,
                heavy_percent: 20,
            },
            targeting: Targeting::Nearest,
            ammunition_capacity: 0,
            unlock_completed_waves: 0,
            levels: [
                TowerLevelRules {
                    damage: 8,
                    range_milli: 3_200,
                    cooldown_ticks: 3,
                    projectile_speed_milli: 900,
                    upgrade_cost: Some(20),
                },
                TowerLevelRules {
                    damage: 12,
                    range_milli: 3_500,
                    cooldown_ticks: 3,
                    projectile_speed_milli: 1_000,
                    upgrade_cost: Some(30),
                },
                TowerLevelRules {
                    damage: 17,
                    range_milli: 3_800,
                    cooldown_ticks: 2,
                    projectile_speed_milli: 1_100,
                    upgrade_cost: None,
                },
            ],
        },
        cannon: TowerArchetypeRules {
            build_cost: 45,
            effectiveness: DamageEffectiveness {
                light_percent: 60,
                armored_percent: 130,
                heavy_percent: 45,
            },
            targeting: Targeting::Nearest,
            ammunition_capacity: 0,
            unlock_completed_waves: 0,
            levels: [
                TowerLevelRules {
                    damage: 18,
                    range_milli: 4_200,
                    cooldown_ticks: 7,
                    projectile_speed_milli: 500,
                    upgrade_cost: Some(30),
                },
                TowerLevelRules {
                    damage: 27,
                    range_milli: 4_500,
                    cooldown_ticks: 6,
                    projectile_speed_milli: 550,
                    upgrade_cost: Some(45),
                },
                TowerLevelRules {
                    damage: 40,
                    range_milli: 4_800,
                    cooldown_ticks: 5,
                    projectile_speed_milli: 600,
                    upgrade_cost: None,
                },
            ],
        },
        precision: TowerArchetypeRules {
            build_cost: 70,
            effectiveness: DamageEffectiveness {
                light_percent: 40,
                armored_percent: 110,
                heavy_percent: 200,
            },
            targeting: Targeting::HeaviestArmor,
            ammunition_capacity: 12,
            unlock_completed_waves: 0,
            levels: [
                TowerLevelRules {
                    damage: 45,
                    range_milli: 5_200,
                    cooldown_ticks: 14,
                    projectile_speed_milli: 1_400,
                    upgrade_cost: Some(50),
                },
                TowerLevelRules {
                    damage: 65,
                    range_milli: 5_600,
                    cooldown_ticks: 13,
                    projectile_speed_milli: 1_500,
                    upgrade_cost: Some(70),
                },
                TowerLevelRules {
                    damage: 90,
                    range_milli: 6_000,
                    cooldown_ticks: 12,
                    projectile_speed_milli: 1_600,
                    upgrade_cost: None,
                },
            ],
        },
    },
    repairs: RepairRules {
        health_per_wood: 4,
        ticks_per_wood: 3,
    },
    raids: RaidRules {
        raiders_per_wave: 4,
        spawn_interval_ticks: 10,
        base_health: 30,
        health_per_wave: 3,
        base_damage: 10,
        damage_increase_every_waves: 3,
        damage_increase_amount: 1,
        speed_milli: 250,
        base_wood_steal: 15,
        wood_steal_per_wave: 2,
        loot_damage_percent: 100,
        basic: RaiderArchetypeRules {
            health: 30,
            armor: ArmorClass::Light,
            damage: 10,
            speed_milli: 250,
            wood_steal: 15,
        },
        advanced: RaiderArchetypeRules {
            health: 60,
            armor: ArmorClass::Armored,
            damage: 18,
            speed_milli: 220,
            wood_steal: 25,
        },
        elite: RaiderArchetypeRules {
            health: 160,
            armor: ArmorClass::Heavy,
            damage: 25,
            speed_milli: 200,
            wood_steal: 70,
        },
        boss: RaiderArchetypeRules {
            health: 700,
            armor: ArmorClass::Heavy,
            damage: 80,
            speed_milli: 150,
            wood_steal: 500,
        },
        wave_plan: WavePlanRules::EMPTY,
    },
    cycle: CycleRules {
        day_length_ticks: 600,
        raid_rally_ticks: 50,
        automatic_raids: true,
        pause_economy_during_raids: true,
    },
    // The opening game stays simple. Ammunition and the tower that needs it
    // arrive with the scenarios that introduce heavily armored raiders.
    roster: Roster::of(&[
        Buildable::Sawmill,
        Buildable::StorageHouse,
        Buildable::House,
        Buildable::Road,
        Buildable::Gate,
        Buildable::ArrowTower,
        Buildable::CannonTower,
    ]),
};
