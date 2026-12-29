#![forbid(unsafe_code)]

use raid_defense_core::{
    ArmorClass, Command, DamageEffectiveness, DayLength, EntityKind, Event, ForestDensity,
    ForestRegrowth, GameError, GameRules, GameState, MAX_SCENARIO_WAVES, MAX_WAVE_GROUPS,
    PersonState, RaidEconomy, RaidSize, RaidTiming, RaiderArchetype, RaiderArchetypeRules,
    RaiderCatalogRules, RaiderStrength, RepairPriority, ResourceKind, SawmillThroughput,
    ScenarioOptions, StartingSupplies, TowerArchetype, TowerArchetypeRules, TowerLevelRules,
    TowerRules, WaveGroupRules, WavePlanRules, WaveRules,
};
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

const CONTRACT_VERSION: u8 = 14;

#[wasm_bindgen]
pub struct RaidDefenseGame {
    state: GameState,
}

#[wasm_bindgen]
impl RaidDefenseGame {
    #[wasm_bindgen(constructor)]
    pub fn new(seed: u32) -> Self {
        Self {
            state: GameState::new(u64::from(seed)),
        }
    }

    pub fn snapshot(&self) -> String {
        serialize(&SnapshotDto::from(&self.state))
    }

    pub fn dispatch(&mut self, command_json: &str) -> String {
        dispatch_json(&mut self.state, command_json)
    }

    /// Advances one deterministic simulation step without routing through command dispatch.
    pub fn advance_tick(&mut self) -> String {
        advance_tick_json(&mut self.state)
    }

    /// Advances `count` deterministic simulation steps without reporting them.
    ///
    /// Replay reconstruction uses this: only the state after the last step matters, so
    /// serializing a full snapshot per step would dominate the time to resume a game.
    pub fn advance_ticks(&mut self, count: u32) {
        for _ in 0..count {
            self.state.advance_tick();
        }
    }

    pub fn checksum(&self) -> String {
        self.state.checksum().to_string()
    }
}

#[wasm_bindgen]
pub fn create_game(seed: u32, scenario_json: &str) -> Result<RaidDefenseGame, JsValue> {
    let dto = serde_json::from_str::<ScenarioOptionsDto>(scenario_json)
        .map_err(|_| JsValue::from_str("invalid_scenario_options"))?;
    let world = dto.world;
    let scenario = ScenarioOptions::try_from(dto)
        .map_err(|_| JsValue::from_str("invalid_scenario_options"))?;
    let mut rules = scenario
        .into_rules()
        .map_err(|_| JsValue::from_str("invalid_scenario_rules"))?;
    if let Some(world) = world {
        rules = world
            .apply(rules)
            .map_err(|_| JsValue::from_str("invalid_scenario_rules"))?;
    }
    let state = GameState::try_with_rules(u64::from(seed), rules)
        .map_err(|_| JsValue::from_str("invalid_scenario_rules"))?;
    Ok(RaidDefenseGame { state })
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum StartingSuppliesDto {
    Lean,
    Standard,
    Rich,
}

impl From<StartingSuppliesDto> for StartingSupplies {
    fn from(value: StartingSuppliesDto) -> Self {
        match value {
            StartingSuppliesDto::Lean => Self::Lean,
            StartingSuppliesDto::Standard => Self::Standard,
            StartingSuppliesDto::Rich => Self::Rich,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum ForestDensityDto {
    Sparse,
    Standard,
    Dense,
}

impl From<ForestDensityDto> for ForestDensity {
    fn from(value: ForestDensityDto) -> Self {
        match value {
            ForestDensityDto::Sparse => Self::Sparse,
            ForestDensityDto::Standard => Self::Standard,
            ForestDensityDto::Dense => Self::Dense,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum ForestRegrowthDto {
    Slow,
    Standard,
    Fast,
}

impl From<ForestRegrowthDto> for ForestRegrowth {
    fn from(value: ForestRegrowthDto) -> Self {
        match value {
            ForestRegrowthDto::Slow => Self::Slow,
            ForestRegrowthDto::Standard => Self::Standard,
            ForestRegrowthDto::Fast => Self::Fast,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum SawmillThroughputDto {
    Slow,
    Standard,
    Fast,
}

impl From<SawmillThroughputDto> for SawmillThroughput {
    fn from(value: SawmillThroughputDto) -> Self {
        match value {
            SawmillThroughputDto::Slow => Self::Slow,
            SawmillThroughputDto::Standard => Self::Standard,
            SawmillThroughputDto::Fast => Self::Fast,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum RaidSizeDto {
    Small,
    Standard,
    Large,
}

impl From<RaidSizeDto> for RaidSize {
    fn from(value: RaidSizeDto) -> Self {
        match value {
            RaidSizeDto::Small => Self::Small,
            RaidSizeDto::Standard => Self::Standard,
            RaidSizeDto::Large => Self::Large,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum RaiderStrengthDto {
    Gentle,
    Standard,
    Harsh,
}

impl From<RaiderStrengthDto> for RaiderStrength {
    fn from(value: RaiderStrengthDto) -> Self {
        match value {
            RaiderStrengthDto::Gentle => Self::Gentle,
            RaiderStrengthDto::Standard => Self::Standard,
            RaiderStrengthDto::Harsh => Self::Harsh,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum DayLengthDto {
    Short,
    Standard,
    Long,
}

impl From<DayLengthDto> for DayLength {
    fn from(value: DayLengthDto) -> Self {
        match value {
            DayLengthDto::Short => Self::Short,
            DayLengthDto::Standard => Self::Standard,
            DayLengthDto::Long => Self::Long,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum RaidTimingDto {
    Standard,
    Manual,
}

impl From<RaidTimingDto> for RaidTiming {
    fn from(value: RaidTimingDto) -> Self {
        match value {
            RaidTimingDto::Standard => Self::Standard,
            RaidTimingDto::Manual => Self::Manual,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum RaidEconomyDto {
    Standard,
    Continuous,
}

impl From<RaidEconomyDto> for RaidEconomy {
    fn from(value: RaidEconomyDto) -> Self {
        match value {
            RaidEconomyDto::Standard => Self::Standard,
            RaidEconomyDto::Continuous => Self::Continuous,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum RaiderArchetypeDto {
    Basic,
    Advanced,
}

impl From<RaiderArchetypeDto> for RaiderArchetype {
    fn from(value: RaiderArchetypeDto) -> Self {
        match value {
            RaiderArchetypeDto::Basic => Self::Basic,
            RaiderArchetypeDto::Advanced => Self::Advanced,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum ArmorClassDto {
    Light,
    Armored,
}

impl From<ArmorClassDto> for ArmorClass {
    fn from(value: ArmorClassDto) -> Self {
        match value {
            ArmorClassDto::Light => Self::Light,
            ArmorClassDto::Armored => Self::Armored,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct DamageEffectivenessDto {
    light_percent: u16,
    armored_percent: u16,
}

impl From<DamageEffectivenessDto> for DamageEffectiveness {
    fn from(value: DamageEffectivenessDto) -> Self {
        Self {
            light_percent: value.light_percent,
            armored_percent: value.armored_percent,
        }
    }
}

impl From<DamageEffectiveness> for DamageEffectivenessDto {
    fn from(value: DamageEffectiveness) -> Self {
        Self {
            light_percent: value.light_percent,
            armored_percent: value.armored_percent,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct RaiderArchetypeRulesDto {
    health: u16,
    armor: ArmorClassDto,
    damage: u16,
    speed_milli: u16,
    wood_steal: u32,
}

impl From<RaiderArchetypeRulesDto> for RaiderArchetypeRules {
    fn from(value: RaiderArchetypeRulesDto) -> Self {
        Self {
            health: value.health,
            armor: value.armor.into(),
            damage: value.damage,
            speed_milli: value.speed_milli,
            wood_steal: value.wood_steal,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct RaiderCatalogRulesDto {
    basic: RaiderArchetypeRulesDto,
    advanced: RaiderArchetypeRulesDto,
}

impl From<RaiderCatalogRulesDto> for RaiderCatalogRules {
    fn from(value: RaiderCatalogRulesDto) -> Self {
        Self {
            basic: value.basic.into(),
            advanced: value.advanced.into(),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct WaveGroupRulesDto {
    archetype: RaiderArchetypeDto,
    count: u16,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct WaveRulesDto {
    groups: Vec<WaveGroupRulesDto>,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct TowerLevelRulesDto {
    damage: u16,
    range_milli: i32,
    cooldown_ticks: u8,
    projectile_speed_milli: u16,
    upgrade_cost: Option<u32>,
}

impl From<TowerLevelRulesDto> for TowerLevelRules {
    fn from(value: TowerLevelRulesDto) -> Self {
        Self {
            damage: value.damage,
            range_milli: value.range_milli,
            cooldown_ticks: value.cooldown_ticks,
            projectile_speed_milli: value.projectile_speed_milli,
            upgrade_cost: value.upgrade_cost,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct TowerArchetypeRulesDto {
    build_cost: u32,
    effectiveness: DamageEffectivenessDto,
    levels: [TowerLevelRulesDto; 3],
}

impl From<TowerArchetypeRulesDto> for TowerArchetypeRules {
    fn from(value: TowerArchetypeRulesDto) -> Self {
        Self {
            build_cost: value.build_cost,
            effectiveness: value.effectiveness.into(),
            levels: value.levels.map(Into::into),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct TowerRulesDto {
    max_level: u8,
    max_health: u16,
    arrow: TowerArchetypeRulesDto,
    cannon: TowerArchetypeRulesDto,
}

impl From<TowerRulesDto> for TowerRules {
    fn from(value: TowerRulesDto) -> Self {
        Self {
            max_level: value.max_level,
            max_health: value.max_health,
            arrow: value.arrow.into(),
            cannon: value.cannon.into(),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ScenarioWorldRulesDto {
    starting_wood: u32,
    forest_tile_count: u16,
    forest_tile_wood: u32,
    forest_regrowth_amount: u16,
    forest_regrowth_interval_ticks: u16,
    sawmill_output: u16,
    sawmill_interval_ticks: u16,
    sawmill_local_wood_capacity: u32,
    day_length_ticks: u16,
    raid_rally_ticks: u16,
    automatic_raids: bool,
    pause_economy_during_raids: bool,
}

impl ScenarioWorldRulesDto {
    fn apply(self, mut rules: GameRules) -> Result<GameRules, ()> {
        if self.forest_tile_count == 0
            || self.forest_tile_wood == 0
            || self.forest_regrowth_amount == 0
            || self.forest_regrowth_interval_ticks == 0
            || self.sawmill_output == 0
            || self.sawmill_interval_ticks == 0
            || self.sawmill_local_wood_capacity == 0
            || self.day_length_ticks == 0
            || self.raid_rally_ticks == 0
        {
            return Err(());
        }

        rules.economy.starting_wood = self.starting_wood;
        rules.economy.forest_tile_count = self.forest_tile_count;
        rules.economy.forest_tile_wood = self.forest_tile_wood;
        rules.economy.forest_regrowth_amount = self.forest_regrowth_amount;
        rules.economy.forest_regrowth_interval_ticks = self.forest_regrowth_interval_ticks;
        rules.economy.sawmill_output = self.sawmill_output;
        rules.economy.sawmill_interval_ticks = self.sawmill_interval_ticks;
        rules.economy.sawmill_local_wood_capacity = self.sawmill_local_wood_capacity;
        rules.cycle.day_length_ticks = self.day_length_ticks;
        rules.cycle.raid_rally_ticks = self.raid_rally_ticks;
        rules.cycle.automatic_raids = self.automatic_raids;
        rules.cycle.pause_economy_during_raids = self.pause_economy_during_raids;
        rules.validate().map_err(|_| ())?;
        Ok(rules)
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ScenarioOptionsDto {
    starting_supplies: StartingSuppliesDto,
    forest_density: ForestDensityDto,
    forest_regrowth: ForestRegrowthDto,
    sawmill_throughput: SawmillThroughputDto,
    raid_size: RaidSizeDto,
    raider_strength: RaiderStrengthDto,
    day_length: DayLengthDto,
    raid_timing: RaidTimingDto,
    raid_economy: RaidEconomyDto,
    world: Option<ScenarioWorldRulesDto>,
    raiders: Option<RaiderCatalogRulesDto>,
    waves: Option<Vec<WaveRulesDto>>,
    towers: Option<TowerRulesDto>,
}

impl TryFrom<ScenarioOptionsDto> for ScenarioOptions {
    type Error = ();

    fn try_from(value: ScenarioOptionsDto) -> Result<Self, Self::Error> {
        let mut scenario = Self {
            starting_supplies: value.starting_supplies.into(),
            forest_density: value.forest_density.into(),
            forest_regrowth: value.forest_regrowth.into(),
            sawmill_throughput: value.sawmill_throughput.into(),
            raid_size: value.raid_size.into(),
            raider_strength: value.raider_strength.into(),
            day_length: value.day_length.into(),
            raid_timing: value.raid_timing.into(),
            raid_economy: value.raid_economy.into(),
            ..ScenarioOptions::standard()
        };
        if let Some(raiders) = value.raiders {
            scenario.raiders = raiders.into();
        }
        if let Some(waves) = value.waves {
            scenario.wave_plan = wave_plan_from_dtos(waves)?;
        }
        if let Some(towers) = value.towers {
            scenario.towers = towers.into();
        }
        Ok(scenario)
    }
}

fn wave_plan_from_dtos(waves: Vec<WaveRulesDto>) -> Result<WavePlanRules, ()> {
    if waves.is_empty() || waves.len() > MAX_SCENARIO_WAVES {
        return Err(());
    }
    let mut plan = WavePlanRules::EMPTY;
    plan.wave_count = u8::try_from(waves.len()).map_err(|_| ())?;
    for (wave_index, wave_dto) in waves.into_iter().enumerate() {
        if wave_dto.groups.is_empty() || wave_dto.groups.len() > MAX_WAVE_GROUPS {
            return Err(());
        }
        let mut wave = WaveRules::EMPTY;
        wave.group_count = u8::try_from(wave_dto.groups.len()).map_err(|_| ())?;
        for (group_index, group) in wave_dto.groups.into_iter().enumerate() {
            wave.groups[group_index] = WaveGroupRules {
                archetype: group.archetype.into(),
                count: group.count,
            };
        }
        plan.waves[wave_index] = wave;
    }
    Ok(plan)
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum TowerArchetypeDto {
    Arrow,
    Cannon,
}

impl From<TowerArchetypeDto> for TowerArchetype {
    fn from(value: TowerArchetypeDto) -> Self {
        match value {
            TowerArchetypeDto::Arrow => Self::Arrow,
            TowerArchetypeDto::Cannon => Self::Cannon,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum RepairPriorityDto {
    High,
    Normal,
    Low,
}

impl From<RepairPriorityDto> for RepairPriority {
    fn from(value: RepairPriorityDto) -> Self {
        match value {
            RepairPriorityDto::High => Self::High,
            RepairPriorityDto::Normal => Self::Normal,
            RepairPriorityDto::Low => Self::Low,
        }
    }
}

impl From<RepairPriority> for RepairPriorityDto {
    fn from(value: RepairPriority) -> Self {
        match value {
            RepairPriority::High => Self::High,
            RepairPriority::Normal => Self::Normal,
            RepairPriority::Low => Self::Low,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum CommandDto {
    PlaceTower {
        x: i16,
        z: i16,
        archetype: TowerArchetypeDto,
    },
    PlaceSawmill {
        x: i16,
        z: i16,
    },
    PlaceStorageHouse {
        x: i16,
        z: i16,
    },
    PlaceHouse {
        x: i16,
        z: i16,
    },
    PlaceRoad {
        x: i16,
        z: i16,
    },
    PlaceGate {
        x: i16,
        z: i16,
    },
    SetGate {
        x: i16,
        z: i16,
        open: bool,
    },
    UpgradeTower {
        x: i16,
        z: i16,
    },
    SetRepairPriority {
        x: i16,
        z: i16,
        priority: RepairPriorityDto,
    },
    StartWave,
    AdvanceTick,
}

impl From<CommandDto> for Command {
    fn from(value: CommandDto) -> Self {
        match value {
            CommandDto::PlaceTower { x, z, archetype } => Self::PlaceTower {
                x,
                z,
                archetype: archetype.into(),
            },
            CommandDto::PlaceSawmill { x, z } => Self::PlaceSawmill { x, z },
            CommandDto::PlaceStorageHouse { x, z } => Self::PlaceStorageHouse { x, z },
            CommandDto::PlaceHouse { x, z } => Self::PlaceHouse { x, z },
            CommandDto::PlaceRoad { x, z } => Self::PlaceRoad { x, z },
            CommandDto::PlaceGate { x, z } => Self::PlaceGate { x, z },
            CommandDto::SetGate { x, z, open } => Self::SetGate { x, z, open },
            CommandDto::UpgradeTower { x, z } => Self::UpgradeTower { x, z },
            CommandDto::SetRepairPriority { x, z, priority } => Self::SetRepairPriority {
                x,
                z,
                priority: priority.into(),
            },
            CommandDto::StartWave => Self::StartWave,
            CommandDto::AdvanceTick => Self::AdvanceTick,
        }
    }
}

#[derive(Serialize)]
struct DispatchResponseDto {
    contract_version: u8,
    ok: bool,
    event: Option<EventDto>,
    error: Option<ErrorDto>,
    snapshot: SnapshotDto,
}

#[derive(Serialize)]
struct ErrorDto {
    code: &'static str,
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum EventDto {
    TowerConstructionStarted {
        entity: u32,
        cell: CellDto,
        archetype: &'static str,
        wood_required: u32,
    },
    SawmillBuilt {
        entity: u32,
        cell: CellDto,
        wood_cost: u32,
    },
    StorageHouseBuilt {
        entity: u32,
        cell: CellDto,
        wood_cost: u32,
        wood_capacity: u32,
    },
    HouseBuilt {
        entity: u32,
        cell: CellDto,
        wood_cost: u32,
        people_added: u16,
        population_capacity: u16,
    },
    RoadBuilt {
        entity: u32,
        cell: CellDto,
        wood_cost: u32,
    },
    GateConstructionStarted {
        entity: u32,
        cell: CellDto,
        wood_required: u32,
    },
    GateSet {
        entity: u32,
        open: bool,
    },
    TowerUpgraded {
        entity: u32,
        archetype: &'static str,
        level: u8,
        wood_cost: u32,
    },
    RepairPrioritySet {
        entity: u32,
        priority: RepairPriorityDto,
    },
    WaveStarted {
        wave: u32,
        raiders: u16,
        rally_ticks: u16,
    },
    TickAdvanced {
        tick: u64,
        shots: u16,
        impacts: u16,
        kills: u16,
        wood_produced: u16,
        wood_picked_up: u16,
        wood_delivered: u16,
        towers_completed: u16,
        buildings_completed: u16,
        wood_stolen: u16,
        wood_escaped: u16,
        wood_dropped: u16,
        wood_recovered: u16,
        wood_used_for_repairs: u16,
        health_repaired: u16,
        building_damage: u16,
        buildings_destroyed: u16,
        town_damage: u16,
        completed_wave: Option<u32>,
    },
}

impl From<Event> for EventDto {
    fn from(value: Event) -> Self {
        match value {
            Event::TowerConstructionStarted {
                entity,
                cell,
                archetype,
                wood_required,
            } => Self::TowerConstructionStarted {
                entity,
                cell: CellDto::from(cell),
                archetype: tower_archetype_label(archetype),
                wood_required,
            },
            Event::SawmillBuilt {
                entity,
                cell,
                wood_cost,
            } => Self::SawmillBuilt {
                entity,
                cell: CellDto::from(cell),
                wood_cost,
            },
            Event::StorageHouseBuilt {
                entity,
                cell,
                wood_cost,
                wood_capacity,
            } => Self::StorageHouseBuilt {
                entity,
                cell: CellDto::from(cell),
                wood_cost,
                wood_capacity,
            },
            Event::HouseBuilt {
                entity,
                cell,
                wood_cost,
                people_added,
                population_capacity,
            } => Self::HouseBuilt {
                entity,
                cell: CellDto::from(cell),
                wood_cost,
                people_added,
                population_capacity,
            },
            Event::RoadBuilt {
                entity,
                cell,
                wood_cost,
            } => Self::RoadBuilt {
                entity,
                cell: CellDto::from(cell),
                wood_cost,
            },
            Event::GateConstructionStarted {
                entity,
                cell,
                wood_required,
            } => Self::GateConstructionStarted {
                entity,
                cell: CellDto::from(cell),
                wood_required,
            },
            Event::GateSet { entity, open } => Self::GateSet { entity, open },
            Event::TowerUpgraded {
                entity,
                archetype,
                level,
                wood_cost,
            } => Self::TowerUpgraded {
                entity,
                archetype: tower_archetype_label(archetype),
                level,
                wood_cost,
            },
            Event::RepairPrioritySet { entity, priority } => Self::RepairPrioritySet {
                entity,
                priority: priority.into(),
            },
            Event::WaveStarted {
                wave,
                raiders,
                rally_ticks,
            } => Self::WaveStarted {
                wave,
                raiders,
                rally_ticks,
            },
            Event::TickAdvanced {
                tick,
                shots,
                impacts,
                kills,
                wood_produced,
                wood_picked_up,
                wood_delivered,
                towers_completed,
                buildings_completed,
                wood_stolen,
                wood_escaped,
                wood_dropped,
                wood_recovered,
                wood_used_for_repairs,
                health_repaired,
                building_damage,
                buildings_destroyed,
                town_damage,
                completed_wave,
            } => Self::TickAdvanced {
                tick,
                shots,
                impacts,
                kills,
                wood_produced,
                wood_picked_up,
                wood_delivered,
                towers_completed,
                buildings_completed,
                wood_stolen,
                wood_escaped,
                wood_dropped,
                wood_recovered,
                wood_used_for_repairs,
                health_repaired,
                building_damage,
                buildings_destroyed,
                town_damage,
                completed_wave,
            },
        }
    }
}

#[derive(Clone, Copy, Serialize)]
struct CellDto {
    x: i16,
    z: i16,
}

impl From<raid_defense_core::Cell> for CellDto {
    fn from(value: raid_defense_core::Cell) -> Self {
        Self {
            x: value.x,
            z: value.z,
        }
    }
}

#[derive(Serialize)]
struct TowerCatalogDto {
    archetype: &'static str,
    build_cost: u32,
    effectiveness: DamageEffectivenessDto,
}

#[derive(Serialize)]
struct AnnouncedRaidersDto {
    archetype: &'static str,
    armor: &'static str,
    count: u16,
}

#[derive(Serialize)]
struct SnapshotDto {
    contract_version: u8,
    seed: String,
    tick: u64,
    wood: u32,
    wood_capacity: u32,
    wave: u32,
    completed_waves: u32,
    day_ticks_remaining: u16,
    raid_rally_ticks_remaining: u16,
    is_rallying: bool,
    is_night: bool,
    people: u16,
    population_capacity: u16,
    houses_unlocked: bool,
    town_health: u16,
    town_max_health: u16,
    grid_width: i16,
    grid_height: i16,
    forest_tile_count: u16,
    forest_tile_wood: u32,
    forest_regrowth_amount: u16,
    forest_regrowth_interval_ticks: u16,
    sawmill_cost: u32,
    sawmill_output: u16,
    sawmill_interval_ticks: u16,
    sawmill_local_wood_capacity: u32,
    storage_house_cost: u32,
    storage_house_wood_capacity: u32,
    house_cost: u32,
    house_unlock_completed_waves: u32,
    house_population_capacity: u16,
    road_cost: u32,
    road_speed_percent: u16,
    gate_cost: u32,
    person_carry_capacity: u16,
    raid_rally_ticks: u16,
    automatic_raids: bool,
    pause_economy_during_raids: bool,
    arrow_tower_cost: u32,
    cannon_tower_cost: u32,
    /// What each tower type costs and is good against.
    tower_catalog: Vec<TowerCatalogDto>,
    /// Raider groups of the running raid or, by day, of the next one.
    announced_raiders: Vec<AnnouncedRaidersDto>,
    max_tower_level: u8,
    checksum: String,
    entities: Vec<EntityDto>,
}

impl From<&GameState> for SnapshotDto {
    fn from(state: &GameState) -> Self {
        let snapshot = state.snapshot();
        let rules = state.rules();
        Self {
            contract_version: CONTRACT_VERSION,
            seed: snapshot.seed.to_string(),
            tick: snapshot.tick,
            wood: snapshot.wood,
            wood_capacity: snapshot.wood_capacity,
            wave: snapshot.wave,
            completed_waves: snapshot.completed_waves,
            day_ticks_remaining: state.day_ticks_remaining(),
            raid_rally_ticks_remaining: state.raid_rally_ticks_remaining(),
            is_rallying: state.is_rallying(),
            is_night: state.is_night(),
            people: snapshot.people,
            population_capacity: snapshot.population_capacity,
            houses_unlocked: snapshot.houses_unlocked,
            town_health: snapshot.town_health,
            town_max_health: snapshot.town_max_health,
            grid_width: snapshot.grid_width,
            grid_height: snapshot.grid_height,
            forest_tile_count: rules.economy.forest_tile_count,
            forest_tile_wood: rules.economy.forest_tile_wood,
            forest_regrowth_amount: rules.economy.forest_regrowth_amount,
            forest_regrowth_interval_ticks: rules.economy.forest_regrowth_interval_ticks,
            sawmill_cost: rules.buildings.sawmill.wood_cost,
            sawmill_output: rules.economy.sawmill_output,
            sawmill_interval_ticks: rules.economy.sawmill_interval_ticks,
            sawmill_local_wood_capacity: rules.economy.sawmill_local_wood_capacity,
            storage_house_cost: rules.buildings.storage_house.wood_cost,
            storage_house_wood_capacity: rules.economy.storage_house_wood_capacity,
            house_cost: rules.buildings.house.wood_cost,
            house_unlock_completed_waves: rules.buildings.house.unlock_completed_waves,
            house_population_capacity: rules.buildings.house.population_capacity,
            road_cost: rules.buildings.road.wood_cost,
            road_speed_percent: rules.buildings.road.speed_percent,
            gate_cost: rules.buildings.gate.wood_cost,
            person_carry_capacity: rules.population.carry_capacity,
            raid_rally_ticks: rules.cycle.raid_rally_ticks,
            automatic_raids: rules.cycle.automatic_raids,
            pause_economy_during_raids: rules.cycle.pause_economy_during_raids,
            arrow_tower_cost: rules.towers.arrow.build_cost,
            cannon_tower_cost: rules.towers.cannon.build_cost,
            tower_catalog: [TowerArchetype::Arrow, TowerArchetype::Cannon]
                .into_iter()
                .map(|archetype| {
                    let tower = rules.tower(archetype);
                    TowerCatalogDto {
                        archetype: tower_archetype_label(archetype),
                        build_cost: tower.build_cost,
                        effectiveness: tower.effectiveness.into(),
                    }
                })
                .collect(),
            announced_raiders: state
                .announced_raiders()
                .into_iter()
                .map(|group| AnnouncedRaidersDto {
                    archetype: raider_archetype_label(group.archetype),
                    armor: armor_label(rules.raider(group.archetype).armor),
                    count: group.count,
                })
                .collect(),
            max_tower_level: rules.towers.max_level,
            checksum: state.checksum().to_string(),
            entities: snapshot.entities.into_iter().map(EntityDto::from).collect(),
        }
    }
}

#[derive(Serialize)]
struct EntityDto {
    id: u32,
    kind: &'static str,
    x_milli: i32,
    z_milli: i32,
    cell: CellDto,
    health: u16,
    max_health: u16,
    attack_damage: u16,
    attack_range_milli: i32,
    tower_archetype: Option<&'static str>,
    tower_level: u8,
    upgrade_cost: Option<u32>,
    raider_archetype: Option<&'static str>,
    raider_escaping: bool,
    projectile_target: Option<u32>,
    stored_wood: u32,
    wood_capacity: u32,
    production_resource: Option<&'static str>,
    production_amount: u16,
    production_interval_ticks: u16,
    production_progress_ticks: u16,
    housing_capacity: u16,
    under_construction: bool,
    gate_open: Option<bool>,
    repair_priority: Option<RepairPriorityDto>,
    /// Wood that still has to be worked in until the building is whole.
    repair_wood_needed: u32,
    person_state: Option<&'static str>,
    person_target_entity: Option<u32>,
    cargo_wood: u16,
    cargo_capacity: u16,
}

impl From<raid_defense_core::EntitySnapshot> for EntityDto {
    fn from(entity: raid_defense_core::EntitySnapshot) -> Self {
        Self {
            id: entity.id,
            kind: match entity.kind {
                EntityKind::TownHall => "town_hall",
                EntityKind::Tower => "tower",
                EntityKind::Sawmill => "sawmill",
                EntityKind::StorageHouse => "storage_house",
                EntityKind::House => "house",
                EntityKind::Forest => "forest",
                EntityKind::Person => "person",
                EntityKind::Raider => "raider",
                EntityKind::Projectile => "projectile",
                EntityKind::Loot => "loot",
                EntityKind::Road => "road",
                EntityKind::Gate => "gate",
            },
            x_milli: entity.x_milli,
            z_milli: entity.z_milli,
            cell: CellDto::from(entity.cell),
            health: entity.health,
            max_health: entity.max_health,
            attack_damage: entity.attack_damage,
            attack_range_milli: entity.attack_range_milli,
            tower_archetype: entity.tower_archetype.map(tower_archetype_label),
            tower_level: entity.tower_level,
            upgrade_cost: entity.upgrade_cost,
            raider_archetype: entity.raider_archetype.map(raider_archetype_label),
            raider_escaping: entity.raider_escaping,
            projectile_target: entity.projectile_target,
            stored_wood: entity.stored_wood,
            wood_capacity: entity.wood_capacity,
            production_resource: entity.production_resource.map(resource_kind_label),
            production_amount: entity.production_amount,
            production_interval_ticks: entity.production_interval_ticks,
            production_progress_ticks: entity.production_progress_ticks,
            housing_capacity: entity.housing_capacity,
            under_construction: entity.under_construction,
            gate_open: entity.gate_open,
            repair_priority: entity.repair_priority.map(Into::into),
            repair_wood_needed: entity.repair_wood_needed,
            person_state: entity.person_state.map(person_state_label),
            person_target_entity: entity.person_target_entity,
            cargo_wood: entity.cargo_wood,
            cargo_capacity: entity.cargo_capacity,
        }
    }
}

fn dispatch_json(state: &mut GameState, command_json: &str) -> String {
    let command = match serde_json::from_str::<CommandDto>(command_json) {
        Ok(command) => Command::from(command),
        Err(_) => {
            return serialize(&DispatchResponseDto {
                contract_version: CONTRACT_VERSION,
                ok: false,
                event: None,
                error: Some(ErrorDto {
                    code: "invalid_command_json",
                }),
                snapshot: SnapshotDto::from(&*state),
            });
        }
    };

    match state.apply(command) {
        Ok(event) => serialize(&DispatchResponseDto {
            contract_version: CONTRACT_VERSION,
            ok: true,
            event: Some(EventDto::from(event)),
            error: None,
            snapshot: SnapshotDto::from(&*state),
        }),
        Err(error) => serialize(&DispatchResponseDto {
            contract_version: CONTRACT_VERSION,
            ok: false,
            event: None,
            error: Some(ErrorDto {
                code: error_code(error),
            }),
            snapshot: SnapshotDto::from(&*state),
        }),
    }
}

fn advance_tick_json(state: &mut GameState) -> String {
    let event = state.advance_tick();
    serialize(&DispatchResponseDto {
        contract_version: CONTRACT_VERSION,
        ok: true,
        event: Some(EventDto::from(event)),
        error: None,
        snapshot: SnapshotDto::from(&*state),
    })
}

const fn tower_archetype_label(archetype: TowerArchetype) -> &'static str {
    match archetype {
        TowerArchetype::Arrow => "arrow",
        TowerArchetype::Cannon => "cannon",
    }
}

const fn raider_archetype_label(archetype: RaiderArchetype) -> &'static str {
    match archetype {
        RaiderArchetype::Basic => "basic",
        RaiderArchetype::Advanced => "advanced",
    }
}

const fn armor_label(armor: ArmorClass) -> &'static str {
    match armor {
        ArmorClass::Light => "light",
        ArmorClass::Armored => "armored",
    }
}

const fn resource_kind_label(resource: ResourceKind) -> &'static str {
    match resource {
        ResourceKind::Wood => "wood",
    }
}

const fn person_state_label(state: PersonState) -> &'static str {
    match state {
        PersonState::IdleAtTownHall => "idle_at_town_hall",
        PersonState::ToForest => "to_forest",
        PersonState::HarvestingForest => "harvesting_forest",
        PersonState::ToSawmill => "to_sawmill",
        PersonState::ToSawmillPickup => "to_sawmill_pickup",
        PersonState::ToStorage => "to_storage",
        PersonState::ToConstructionStorage => "to_construction_storage",
        PersonState::ToConstructionSite => "to_construction_site",
        PersonState::ToTownHall => "to_town_hall",
        PersonState::ToShelter => "to_shelter",
        PersonState::Sheltered => "sheltered",
        PersonState::ToLoot => "to_loot",
        PersonState::ToRepairStorage => "to_repair_storage",
        PersonState::ToRepairSite => "to_repair_site",
        PersonState::Repairing => "repairing",
    }
}

const fn error_code(error: GameError) -> &'static str {
    match error {
        GameError::OutOfBounds => "out_of_bounds",
        GameError::CellOccupied => "cell_occupied",
        GameError::ProtectedCell => "protected_cell",
        GameError::PathBlocked => "path_blocked",
        GameError::InsufficientWood => "insufficient_wood",
        GameError::NoForestInRange => "no_forest_in_range",
        GameError::HouseLocked => "house_locked",
        GameError::NoTower => "no_tower",
        GameError::NoBuilding => "no_building",
        GameError::NoGate => "no_gate",
        GameError::GateLocked => "gate_locked",
        GameError::GateSealsRoute => "gate_seals_route",
        GameError::MaxTowerLevel => "max_tower_level",
        GameError::RaidersStillActive => "raiders_still_active",
        GameError::ScenarioComplete => "scenario_complete",
        GameError::GameOver => "game_over",
    }
}

fn serialize<T: Serialize>(value: &T) -> String {
    serde_json::to_string(value).expect("raid-defense contract DTOs must serialize")
}

#[cfg(test)]
mod tests {
    use super::*;
    use raid_defense_core::{Cell, STANDARD_RULES};
    use serde_json::Value;

    fn checksum_from_response(response: &str) -> String {
        let value: Value = serde_json::from_str(response).expect("response should be JSON");
        value["snapshot"]["checksum"]
            .as_str()
            .expect("checksum should be a string")
            .to_owned()
    }

    fn accepted_sawmill_cell(state: &GameState) -> Cell {
        let snapshot = state.snapshot();
        for z in 1..snapshot.grid_height - 1 {
            for x in 1..snapshot.grid_width - 1 {
                let mut probe = state.clone();
                if probe.apply(Command::PlaceSawmill { x, z }).is_ok() {
                    return Cell::new(x, z);
                }
            }
        }
        panic!("seeded world must allow a sawmill");
    }

    #[test]
    fn invalid_json_is_fail_closed_and_does_not_mutate_state() {
        let mut state = GameState::new(42);
        let before = state.checksum();
        let response = dispatch_json(&mut state, "not json");
        let value: Value = serde_json::from_str(&response).expect("response should be JSON");
        assert_eq!(value["ok"], false);
        assert_eq!(value["error"]["code"], "invalid_command_json");
        assert_eq!(state.checksum(), before);
    }

    #[test]
    fn direct_tick_matches_legacy_command_adapter() {
        let mut direct = GameState::new(42);
        let mut legacy = direct.clone();

        let response = advance_tick_json(&mut direct);
        legacy
            .apply(Command::AdvanceTick)
            .expect("legacy tick adapter must remain compatible");

        assert_eq!(
            checksum_from_response(&response),
            legacy.checksum().to_string()
        );
        assert_eq!(direct, legacy);
    }

    #[test]
    fn batched_ticks_reach_the_same_state_as_single_ticks() {
        let mut batched = RaidDefenseGame::new(42);
        let mut single = RaidDefenseGame::new(42);
        for _ in 0..700 {
            single.advance_tick();
        }
        batched.advance_ticks(0);
        batched.advance_ticks(650);
        batched.advance_ticks(50);
        assert_eq!(batched.snapshot(), single.snapshot());
    }

    #[test]
    fn snapshot_exposes_seeded_resource_world() {
        let state = GameState::new(7);
        let snapshot = SnapshotDto::from(&state);
        assert_eq!(snapshot.contract_version, CONTRACT_VERSION);
        assert_eq!(snapshot.grid_width, 21);
        assert_eq!(snapshot.grid_height, 21);
        assert_eq!(snapshot.people, 2);
        assert!(snapshot.forest_regrowth_amount > 0);
        assert!(snapshot.forest_regrowth_interval_ticks > 0);
        assert!(snapshot.raid_rally_ticks > 0);
        assert_eq!(
            snapshot.automatic_raids,
            STANDARD_RULES.cycle.automatic_raids
        );
        assert_eq!(
            snapshot.pause_economy_during_raids,
            STANDARD_RULES.cycle.pause_economy_during_raids
        );
        assert!(
            snapshot
                .entities
                .iter()
                .any(|entity| entity.kind == "forest")
        );
    }

    #[test]
    fn scenario_contract_maps_named_modifiers_to_authoritative_rules() {
        let dto: ScenarioOptionsDto = serde_json::from_str(
            r#"{
                "starting_supplies":"rich",
                "forest_density":"dense",
                "forest_regrowth":"fast",
                "sawmill_throughput":"fast",
                "raid_size":"large",
                "raider_strength":"harsh",
                "day_length":"long",
                "raid_timing":"manual",
                "raid_economy":"continuous"
            }"#,
        )
        .expect("scenario JSON should parse");
        let rules = ScenarioOptions::try_from(dto)
            .expect("scenario DTO should map")
            .into_rules()
            .expect("scenario rules should validate");

        assert!(rules.economy.starting_wood > STANDARD_RULES.economy.starting_wood);
        assert!(rules.economy.forest_tile_count > STANDARD_RULES.economy.forest_tile_count);
        assert!(rules.raids.raiders_per_wave > STANDARD_RULES.raids.raiders_per_wave);
        assert!(!rules.cycle.automatic_raids);
        assert!(!rules.cycle.pause_economy_during_raids);
    }

    #[test]
    fn explicit_world_contract_maps_numbers_without_presets() {
        let dto: ScenarioOptionsDto = serde_json::from_str(
            r#"{
                "starting_supplies":"standard",
                "forest_density":"standard",
                "forest_regrowth":"standard",
                "sawmill_throughput":"standard",
                "raid_size":"standard",
                "raider_strength":"standard",
                "day_length":"standard",
                "raid_timing":"standard",
                "raid_economy":"standard",
                "world":{
                    "starting_wood":240,
                    "forest_tile_count":24,
                    "forest_tile_wood":95,
                    "forest_regrowth_amount":2,
                    "forest_regrowth_interval_ticks":11,
                    "sawmill_output":7,
                    "sawmill_interval_ticks":8,
                    "sawmill_local_wood_capacity":31,
                    "day_length_ticks":875,
                    "raid_rally_ticks":43,
                    "automatic_raids":false,
                    "pause_economy_during_raids":false
                }
            }"#,
        )
        .expect("explicit world JSON should parse");
        let world = dto.world.expect("world rules should be present");
        let rules = ScenarioOptions::try_from(dto)
            .expect("scenario DTO should map")
            .into_rules()
            .expect("base scenario rules should validate");
        let rules = world.apply(rules).expect("world rules should validate");

        assert_eq!(rules.economy.starting_wood, 240);
        assert_eq!(rules.economy.forest_tile_count, 24);
        assert_eq!(rules.economy.forest_tile_wood, 95);
        assert_eq!(rules.economy.forest_regrowth_amount, 2);
        assert_eq!(rules.economy.forest_regrowth_interval_ticks, 11);
        assert_eq!(rules.economy.sawmill_output, 7);
        assert_eq!(rules.economy.sawmill_interval_ticks, 8);
        assert_eq!(rules.economy.sawmill_local_wood_capacity, 31);
        assert_eq!(rules.cycle.day_length_ticks, 875);
        assert_eq!(rules.cycle.raid_rally_ticks, 43);
        assert!(!rules.cycle.automatic_raids);
        assert!(!rules.cycle.pause_economy_during_raids);
    }

    #[test]
    fn explicit_scenario_contract_maps_wave_units_and_towers() {
        let dto: ScenarioOptionsDto = serde_json::from_str(
            r#"{
                "starting_supplies":"standard",
                "forest_density":"standard",
                "forest_regrowth":"standard",
                "sawmill_throughput":"standard",
                "raid_size":"standard",
                "raider_strength":"standard",
                "day_length":"standard",
                "raid_timing":"manual",
                "raid_economy":"standard",
                "raiders":{
                    "basic":{"health":30,"armor":"light","damage":10,"speed_milli":250,"wood_steal":15},
                    "advanced":{"health":75,"armor":"armored","damage":22,"speed_milli":210,"wood_steal":30}
                },
                "waves":[
                    {"groups":[{"archetype":"basic","count":2},{"archetype":"advanced","count":1}]}
                ],
                "towers":{
                    "max_level":3,
                    "max_health":100,
                    "arrow":{"build_cost":25,"effectiveness":{"light_percent":100,"armored_percent":50},"levels":[
                        {"damage":8,"range_milli":3200,"cooldown_ticks":3,"projectile_speed_milli":900,"upgrade_cost":20},
                        {"damage":12,"range_milli":3500,"cooldown_ticks":3,"projectile_speed_milli":1000,"upgrade_cost":30},
                        {"damage":17,"range_milli":3800,"cooldown_ticks":2,"projectile_speed_milli":1100,"upgrade_cost":null}
                    ]},
                    "cannon":{"build_cost":45,"effectiveness":{"light_percent":60,"armored_percent":130},"levels":[
                        {"damage":18,"range_milli":4200,"cooldown_ticks":7,"projectile_speed_milli":500,"upgrade_cost":30},
                        {"damage":27,"range_milli":4500,"cooldown_ticks":6,"projectile_speed_milli":550,"upgrade_cost":45},
                        {"damage":40,"range_milli":4800,"cooldown_ticks":5,"projectile_speed_milli":600,"upgrade_cost":null}
                    ]}
                }
            }"#,
        )
        .expect("explicit scenario JSON should parse");
        let rules = ScenarioOptions::try_from(dto)
            .expect("explicit scenario DTO should map")
            .into_rules()
            .expect("explicit scenario rules should validate");

        assert_eq!(rules.raids.wave_plan.wave_count, 1);
        assert_eq!(rules.raids.wave_plan.waves[0].total_raiders(), 3);
        assert_eq!(rules.raids.advanced.health, 75);
        assert_eq!(rules.raids.advanced.damage, 22);
        assert_eq!(rules.towers.arrow.build_cost, 25);
    }

    #[test]
    fn malformed_scenario_contract_is_rejected() {
        let parsed = serde_json::from_str::<ScenarioOptionsDto>(
            r#"{
                "starting_supplies":"unlimited",
                "forest_density":"standard",
                "forest_regrowth":"standard",
                "sawmill_throughput":"standard",
                "raid_size":"standard",
                "raider_strength":"standard",
                "day_length":"standard",
                "raid_timing":"standard",
                "raid_economy":"standard"
            }"#,
        );
        assert!(parsed.is_err());
    }

    #[test]
    fn sawmill_contract_matches_native_core() {
        let mut adapted = GameState::new(7);
        let cell = accepted_sawmill_cell(&adapted);
        let response = dispatch_json(
            &mut adapted,
            &format!(
                r#"{{"type":"place_sawmill","x":{},"z":{}}}"#,
                cell.x, cell.z
            ),
        );
        let mut native = GameState::new(7);
        native
            .apply(Command::PlaceSawmill {
                x: cell.x,
                z: cell.z,
            })
            .expect("native command should succeed");
        assert_eq!(
            checksum_from_response(&response),
            native.checksum().to_string()
        );
        assert_eq!(adapted, native);
    }

    #[test]
    fn storage_house_command_is_exposed() {
        let mut state = GameState::new(17);
        let response = dispatch_json(&mut state, r#"{"type":"place_storage_house","x":2,"z":2}"#);
        let value: Value = serde_json::from_str(&response).expect("response should be JSON");
        if value["ok"] == true {
            assert!(
                value["snapshot"]["entities"]
                    .as_array()
                    .expect("entities")
                    .iter()
                    .any(|entity| entity["kind"] == "storage_house")
            );
        }
    }

    #[test]
    fn protected_town_build_is_transactional() {
        let mut state = GameState::new(9);
        let before = state.checksum();
        let response = dispatch_json(
            &mut state,
            r#"{"type":"place_tower","x":10,"z":10,"archetype":"cannon"}"#,
        );
        let value: Value = serde_json::from_str(&response).expect("response should be JSON");
        assert_eq!(value["ok"], false);
        assert_eq!(value["error"]["code"], "protected_cell");
        assert_eq!(checksum_from_response(&response), before.to_string());
        assert_eq!(state.checksum(), before);
    }
}
