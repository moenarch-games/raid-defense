#![forbid(unsafe_code)]

use raid_defense_core::{
    ArmorClass, Buildable, Cell, Command, DamageEffectiveness, DayLength, Edge, EntityKind, Event,
    ForestDensity, ForestRegrowth, FrontierSide, GameError, GameRules, GameState,
    MAX_FRONTIER_REGIONS, MAX_LANDMARKS, MAX_OBJECTIVES, MAX_SCENARIO_WAVES, MAX_WAVE_GROUPS,
    MapRules, ObjectiveRules, ObjectiveStatus, PersonState, RaidEconomy, RaidSize, RaidTiming,
    RaiderArchetype, RaiderArchetypeRules, RaiderCatalogRules, RaiderStrength, RegionSnapshot,
    RegionStatus, RepairPriority, ResourceKind, Roster, SawmillThroughput, ScenarioOptions,
    StartingSupplies, Targeting, TickCue, TowerArchetype, TowerArchetypeRules, TowerLevelRules,
    TowerRules, WaveGroupRules, WavePlanRules, WaveRules,
};
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

const CONTRACT_VERSION: u8 = 19;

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
    Elite,
    Boss,
}

impl From<RaiderArchetypeDto> for RaiderArchetype {
    fn from(value: RaiderArchetypeDto) -> Self {
        match value {
            RaiderArchetypeDto::Basic => Self::Basic,
            RaiderArchetypeDto::Advanced => Self::Advanced,
            RaiderArchetypeDto::Elite => Self::Elite,
            RaiderArchetypeDto::Boss => Self::Boss,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum ArmorClassDto {
    Light,
    Armored,
    Heavy,
}

impl From<ArmorClassDto> for ArmorClass {
    fn from(value: ArmorClassDto) -> Self {
        match value {
            ArmorClassDto::Light => Self::Light,
            ArmorClassDto::Armored => Self::Armored,
            ArmorClassDto::Heavy => Self::Heavy,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct DamageEffectivenessDto {
    light_percent: u16,
    armored_percent: u16,
    heavy_percent: u16,
}

impl From<DamageEffectivenessDto> for DamageEffectiveness {
    fn from(value: DamageEffectivenessDto) -> Self {
        Self {
            light_percent: value.light_percent,
            armored_percent: value.armored_percent,
            heavy_percent: value.heavy_percent,
        }
    }
}

impl From<DamageEffectiveness> for DamageEffectivenessDto {
    fn from(value: DamageEffectiveness) -> Self {
        Self {
            light_percent: value.light_percent,
            armored_percent: value.armored_percent,
            heavy_percent: value.heavy_percent,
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
    elite: RaiderArchetypeRulesDto,
    boss: RaiderArchetypeRulesDto,
}

impl From<RaiderCatalogRulesDto> for RaiderCatalogRules {
    fn from(value: RaiderCatalogRulesDto) -> Self {
        Self {
            basic: value.basic.into(),
            advanced: value.advanced.into(),
            elite: value.elite.into(),
            boss: value.boss.into(),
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
#[serde(rename_all = "snake_case")]
enum TargetingDto {
    Nearest,
    HeaviestArmor,
}

impl From<TargetingDto> for Targeting {
    fn from(value: TargetingDto) -> Self {
        match value {
            TargetingDto::Nearest => Self::Nearest,
            TargetingDto::HeaviestArmor => Self::HeaviestArmor,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct TowerArchetypeRulesDto {
    build_cost: u32,
    effectiveness: DamageEffectivenessDto,
    targeting: TargetingDto,
    ammunition_capacity: u16,
    crew: u16,
    splash_radius_milli: i32,
    unlock_completed_waves: u32,
    levels: [TowerLevelRulesDto; 3],
}

impl From<TowerArchetypeRulesDto> for TowerArchetypeRules {
    fn from(value: TowerArchetypeRulesDto) -> Self {
        Self {
            build_cost: value.build_cost,
            effectiveness: value.effectiveness.into(),
            targeting: value.targeting.into(),
            ammunition_capacity: value.ammunition_capacity,
            crew: value.crew,
            splash_radius_milli: value.splash_radius_milli,
            unlock_completed_waves: value.unlock_completed_waves,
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
    precision: TowerArchetypeRulesDto,
    siege: TowerArchetypeRulesDto,
}

impl From<TowerRulesDto> for TowerRules {
    fn from(value: TowerRulesDto) -> Self {
        Self {
            max_level: value.max_level,
            max_health: value.max_health,
            arrow: value.arrow.into(),
            cannon: value.cannon.into(),
            precision: value.precision.into(),
            siege: value.siege.into(),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ScenarioWorldRulesDto {
    starting_wood: u32,
    /// People at the start. The Town Hall has room for all of them.
    starting_people: u16,
    house_unlock_completed_waves: u32,
    forest_tile_count: u16,
    forest_tile_wood: u32,
    forest_regrowth_amount: u16,
    forest_regrowth_interval_ticks: u16,
    sawmill_output: u16,
    sawmill_interval_ticks: u16,
    sawmill_local_wood_capacity: u32,
    day_length_ticks: u16,
    raid_rally_ticks: u16,
    raid_spawn_interval_ticks: u16,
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
            || self.starting_people == 0
            || self.raid_spawn_interval_ticks == 0
        {
            return Err(());
        }

        rules.economy.starting_wood = self.starting_wood;
        rules.population.starting_people = self.starting_people;
        rules.population.base_capacity = self.starting_people;
        rules.buildings.house.unlock_completed_waves = self.house_unlock_completed_waves;
        rules.economy.forest_tile_count = self.forest_tile_count;
        rules.economy.forest_tile_wood = self.forest_tile_wood;
        rules.economy.forest_regrowth_amount = self.forest_regrowth_amount;
        rules.economy.forest_regrowth_interval_ticks = self.forest_regrowth_interval_ticks;
        rules.economy.sawmill_output = self.sawmill_output;
        rules.economy.sawmill_interval_ticks = self.sawmill_interval_ticks;
        rules.economy.sawmill_local_wood_capacity = self.sawmill_local_wood_capacity;
        rules.cycle.day_length_ticks = self.day_length_ticks;
        rules.cycle.raid_rally_ticks = self.raid_rally_ticks;
        rules.raids.spawn_interval_ticks = self.raid_spawn_interval_ticks;
        rules.cycle.automatic_raids = self.automatic_raids;
        rules.cycle.pause_economy_during_raids = self.pause_economy_during_raids;
        rules.validate().map_err(|_| ())?;
        Ok(rules)
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum BuildableDto {
    Sawmill,
    StorageHouse,
    House,
    Road,
    Gate,
    Workshop,
    Arrow,
    Cannon,
    Precision,
    Siege,
    Outpost,
}

impl From<BuildableDto> for Buildable {
    fn from(value: BuildableDto) -> Self {
        match value {
            BuildableDto::Sawmill => Self::Sawmill,
            BuildableDto::StorageHouse => Self::StorageHouse,
            BuildableDto::House => Self::House,
            BuildableDto::Road => Self::Road,
            BuildableDto::Gate => Self::Gate,
            BuildableDto::Workshop => Self::Workshop,
            BuildableDto::Arrow => Self::ArrowTower,
            BuildableDto::Cannon => Self::CannonTower,
            BuildableDto::Precision => Self::PrecisionTower,
            BuildableDto::Siege => Self::SiegeTower,
            BuildableDto::Outpost => Self::Outpost,
        }
    }
}

const fn buildable_label(buildable: Buildable) -> &'static str {
    match buildable {
        Buildable::Sawmill => "sawmill",
        Buildable::StorageHouse => "storage_house",
        Buildable::House => "house",
        Buildable::Road => "road",
        Buildable::Gate => "gate",
        Buildable::Workshop => "workshop",
        Buildable::ArrowTower => "arrow",
        Buildable::CannonTower => "cannon",
        Buildable::PrecisionTower => "precision",
        Buildable::SiegeTower => "siege",
        Buildable::Outpost => "outpost",
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum FrontierSideDto {
    East,
    South,
}

impl From<FrontierSideDto> for FrontierSide {
    fn from(value: FrontierSideDto) -> Self {
        match value {
            FrontierSideDto::East => Self::East,
            FrontierSideDto::South => Self::South,
        }
    }
}

impl From<FrontierSide> for FrontierSideDto {
    fn from(value: FrontierSide) -> Self {
        match value {
            FrontierSide::East => Self::East,
            FrontierSide::South => Self::South,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
enum EdgeDto {
    North,
    East,
    South,
    West,
}

impl From<EdgeDto> for Edge {
    fn from(value: EdgeDto) -> Self {
        match value {
            EdgeDto::North => Self::North,
            EdgeDto::East => Self::East,
            EdgeDto::South => Self::South,
            EdgeDto::West => Self::West,
        }
    }
}

/// The shape of the home map: its gates, and rocks as `[x, z]` pairs.
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct MapDto {
    gates: Vec<EdgeDto>,
    landmarks: Vec<[i16; 2]>,
}

impl TryFrom<MapDto> for MapRules {
    type Error = ();

    fn try_from(value: MapDto) -> Result<Self, Self::Error> {
        let mut map = Self {
            gates: [false; 4],
            ..Self::OPEN
        };
        for edge in value.gates {
            map.gates[Edge::from(edge) as usize] = true;
        }
        if value.landmarks.len() > MAX_LANDMARKS {
            return Err(());
        }
        map.landmark_count = u8::try_from(value.landmarks.len()).map_err(|_| ())?;
        for (slot, [x, z]) in map.landmarks.iter_mut().zip(value.landmarks) {
            *slot = Cell::new(x, z);
        }
        Ok(map)
    }
}

/// An optional goal and its target, in both directions of the contract.
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct ObjectiveDto {
    kind: ObjectiveKindDto,
    target: u32,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum ObjectiveKindDto {
    StoreWood,
    LoseAtMost,
    KeepTownHall,
    HoldRegions,
}

impl From<ObjectiveDto> for ObjectiveRules {
    fn from(value: ObjectiveDto) -> Self {
        let target = value.target;
        match value.kind {
            ObjectiveKindDto::StoreWood => Self::StoreWood { amount: target },
            ObjectiveKindDto::LoseAtMost => Self::LoseAtMost { amount: target },
            ObjectiveKindDto::KeepTownHall => Self::KeepTownHall { percent: target },
            ObjectiveKindDto::HoldRegions => Self::HoldRegions { count: target },
        }
    }
}

impl From<ObjectiveRules> for ObjectiveDto {
    fn from(value: ObjectiveRules) -> Self {
        let (_, target) = value.parts();
        let kind = match value {
            ObjectiveRules::StoreWood { .. } => ObjectiveKindDto::StoreWood,
            ObjectiveRules::LoseAtMost { .. } => ObjectiveKindDto::LoseAtMost,
            ObjectiveRules::KeepTownHall { .. } => ObjectiveKindDto::KeepTownHall,
            ObjectiveRules::HoldRegions { .. } => ObjectiveKindDto::HoldRegions,
        };
        Self { kind, target }
    }
}

/// A region beyond the home map that this scenario offers.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct FrontierRegionDto {
    side: FrontierSideDto,
    forest_tile_count: u16,
    forest_tile_wood: u32,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ScenarioOptionsDto {
    /// Which authored scenario this is. The browser keeps it with the save; it
    /// has no effect on the rules.
    #[allow(dead_code)]
    id: Option<String>,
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
    roster: Option<Vec<BuildableDto>>,
    frontier: Option<Vec<FrontierRegionDto>>,
    map: Option<MapDto>,
    objectives: Option<Vec<ObjectiveDto>>,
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
        if let Some(roster) = value.roster {
            let roster = roster.into_iter().map(Buildable::from).collect::<Vec<_>>();
            scenario.roster = Roster::of(&roster);
        }
        if let Some(map) = value.map {
            scenario.map = map.try_into()?;
        }
        if let Some(objectives) = value.objectives {
            if objectives.len() > MAX_OBJECTIVES {
                return Err(());
            }
            scenario.objectives.objective_count = u8::try_from(objectives.len()).map_err(|_| ())?;
            for (slot, objective) in scenario.objectives.objectives.iter_mut().zip(objectives) {
                *slot = objective.into();
            }
        }
        if let Some(regions) = value.frontier {
            if regions.len() > MAX_FRONTIER_REGIONS {
                return Err(());
            }
            scenario.frontier.region_count = u8::try_from(regions.len()).map_err(|_| ())?;
            for (slot, region) in scenario.frontier.regions.iter_mut().zip(regions) {
                slot.side = region.side.into();
                slot.forest_tile_count = region.forest_tile_count;
                slot.forest_tile_wood = region.forest_tile_wood;
            }
        }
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
    Precision,
    Siege,
}

impl From<TowerArchetypeDto> for TowerArchetype {
    fn from(value: TowerArchetypeDto) -> Self {
        match value {
            TowerArchetypeDto::Arrow => Self::Arrow,
            TowerArchetypeDto::Cannon => Self::Cannon,
            TowerArchetypeDto::Precision => Self::Precision,
            TowerArchetypeDto::Siege => Self::Siege,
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
    PlaceWorkshop {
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
    ContinueEndless,
    ExploreRegion {
        region: u8,
    },
    PlaceOutpost {
        x: i16,
        z: i16,
    },
    SetTowerCrew {
        x: i16,
        z: i16,
        crew: u16,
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
            CommandDto::PlaceWorkshop { x, z } => Self::PlaceWorkshop { x, z },
            CommandDto::SetGate { x, z, open } => Self::SetGate { x, z, open },
            CommandDto::UpgradeTower { x, z } => Self::UpgradeTower { x, z },
            CommandDto::ContinueEndless => Self::ContinueEndless,
            CommandDto::ExploreRegion { region } => Self::ExploreRegion { region },
            CommandDto::PlaceOutpost { x, z } => Self::PlaceOutpost { x, z },
            CommandDto::SetTowerCrew { x, z, crew } => Self::SetTowerCrew { x, z, crew },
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
    /// What to show for a live step. Commands, batches and replays have none, so
    /// nothing that happened before a load is ever shown again.
    cues: Vec<CueDto>,
    snapshot: SnapshotDto,
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum CueDto {
    Harvest {
        x_milli: i32,
        z_milli: i32,
    },
    Impact {
        archetype: &'static str,
        x_milli: i32,
        z_milli: i32,
    },
}

impl From<TickCue> for CueDto {
    fn from(cue: TickCue) -> Self {
        match cue {
            TickCue::Harvest { at } => Self::Harvest {
                x_milli: at.x_milli,
                z_milli: at.z_milli,
            },
            TickCue::Impact { archetype, at } => Self::Impact {
                archetype: tower_archetype_label(archetype),
                x_milli: at.x_milli,
                z_milli: at.z_milli,
            },
        }
    }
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
    WorkshopBuilt {
        entity: u32,
        cell: CellDto,
        wood_cost: u32,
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
    EndlessStarted {
        after_wave: u32,
    },
    ExpeditionStarted {
        region: u8,
        explorer: u32,
    },
    OutpostStarted {
        entity: u32,
        cell: CellDto,
        wood_required: u32,
    },
    TowerCrewSet {
        entity: u32,
        crew: u16,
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
        ammunition_made: u16,
        ammunition_delivered: u16,
        regions_discovered: u16,
        regions_claimed: u16,
        regions_lost: u16,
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
            Event::WorkshopBuilt {
                entity,
                cell,
                wood_cost,
            } => Self::WorkshopBuilt {
                entity,
                cell: CellDto::from(cell),
                wood_cost,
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
            Event::EndlessStarted { after_wave } => Self::EndlessStarted { after_wave },
            Event::ExpeditionStarted { region, explorer } => {
                Self::ExpeditionStarted { region, explorer }
            }
            Event::OutpostStarted {
                entity,
                cell,
                wood_required,
            } => Self::OutpostStarted {
                entity,
                cell: CellDto::from(cell),
                wood_required,
            },
            Event::TowerCrewSet { entity, crew } => Self::TowerCrewSet { entity, crew },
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
                ammunition_made,
                ammunition_delivered,
                regions_discovered,
                regions_claimed,
                regions_lost,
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
                ammunition_made,
                ammunition_delivered,
                regions_discovered,
                regions_claimed,
                regions_lost,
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
struct ObjectiveStateDto {
    #[serde(flatten)]
    objective: ObjectiveDto,
    progress: u32,
    status: &'static str,
}

#[derive(Serialize)]
struct RegionDto {
    id: u8,
    side: FrontierSideDto,
    status: &'static str,
    first: CellDto,
    last: CellDto,
    survey_ticks_remaining: u16,
    explorer: Option<u32>,
}

impl From<&RegionSnapshot> for RegionDto {
    fn from(region: &RegionSnapshot) -> Self {
        Self {
            id: region.id,
            side: region.side.into(),
            status: match region.status {
                RegionStatus::Unknown => "unknown",
                RegionStatus::Discovered => "discovered",
                RegionStatus::Claimed => "claimed",
                RegionStatus::Lost => "lost",
            },
            first: region.first.into(),
            last: region.last.into(),
            survey_ticks_remaining: region.survey_ticks_remaining,
            explorer: region.explorer,
        }
    }
}

#[derive(Serialize)]
struct TowerCatalogDto {
    archetype: &'static str,
    build_cost: u32,
    effectiveness: DamageEffectivenessDto,
    ammunition_capacity: u16,
    crew: u16,
    splash_radius_milli: i32,
    unlock_completed_waves: u32,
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
    /// Gates that raiders come through now.
    entrances: Vec<CellDto>,
    regions: Vec<RegionDto>,
    /// Raids in the scenario; zero when the game has no last raid.
    scenario_waves: u32,
    won: bool,
    endless: bool,
    objectives: Vec<ObjectiveStateDto>,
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
    workshop_cost: u32,
    outpost_cost: u32,
    /// What the scenario lets the player build.
    roster: Vec<&'static str>,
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
            entrances: snapshot
                .entrances
                .iter()
                .map(|entrance| CellDto::from(entrance.cell))
                .collect(),
            regions: snapshot.regions.iter().map(RegionDto::from).collect(),
            scenario_waves: snapshot.scenario_waves,
            won: snapshot.won,
            endless: snapshot.endless,
            objectives: snapshot
                .objectives
                .iter()
                .map(|objective| ObjectiveStateDto {
                    objective: objective.kind.into(),
                    progress: objective.progress,
                    status: match objective.status {
                        ObjectiveStatus::Open => "open",
                        ObjectiveStatus::Achieved => "achieved",
                        ObjectiveStatus::Failed => "failed",
                    },
                })
                .collect(),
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
            workshop_cost: rules.buildings.workshop.wood_cost,
            outpost_cost: rules.frontier.outpost.wood_cost,
            roster: Buildable::ALL
                .into_iter()
                .filter(|buildable| rules.roster.allows(*buildable))
                .map(buildable_label)
                .collect(),
            person_carry_capacity: rules.population.carry_capacity,
            raid_rally_ticks: rules.cycle.raid_rally_ticks,
            automatic_raids: rules.cycle.automatic_raids,
            pause_economy_during_raids: rules.cycle.pause_economy_during_raids,
            arrow_tower_cost: rules.towers.arrow.build_cost,
            cannon_tower_cost: rules.towers.cannon.build_cost,
            tower_catalog: TowerArchetype::ALL
                .into_iter()
                .map(|archetype| {
                    let tower = rules.tower(archetype);
                    TowerCatalogDto {
                        archetype: tower_archetype_label(archetype),
                        build_cost: tower.build_cost,
                        effectiveness: tower.effectiveness.into(),
                        ammunition_capacity: tower.ammunition_capacity,
                        crew: tower.crew,
                        splash_radius_milli: tower.splash_radius_milli,
                        unlock_completed_waves: tower.unlock_completed_waves,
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
    active: bool,
    crew_needed: u16,
    crew_assigned: u16,
    crew_present: u16,
    ammunition: u16,
    ammunition_capacity: u16,
    gate_open: Option<bool>,
    repair_priority: Option<RepairPriorityDto>,
    /// Wood that still has to be worked in until the building is whole.
    repair_wood_needed: u32,
    person_state: Option<&'static str>,
    person_target_entity: Option<u32>,
    cargo_wood: u16,
    cargo_ammunition: u16,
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
                EntityKind::Workshop => "workshop",
                EntityKind::Outpost => "outpost",
                EntityKind::Rock => "rock",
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
            active: entity.active,
            crew_needed: entity.crew_needed,
            crew_assigned: entity.crew_assigned,
            crew_present: entity.crew_present,
            ammunition: entity.ammunition,
            ammunition_capacity: entity.ammunition_capacity,
            gate_open: entity.gate_open,
            repair_priority: entity.repair_priority.map(Into::into),
            repair_wood_needed: entity.repair_wood_needed,
            person_state: entity.person_state.map(person_state_label),
            person_target_entity: entity.person_target_entity,
            cargo_wood: entity.cargo_wood,
            cargo_ammunition: entity.cargo_ammunition,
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
                cues: Vec::new(),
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
            cues: Vec::new(),
            snapshot: SnapshotDto::from(&*state),
        }),
        Err(error) => serialize(&DispatchResponseDto {
            contract_version: CONTRACT_VERSION,
            ok: false,
            event: None,
            error: Some(ErrorDto {
                code: error_code(error),
            }),
            cues: Vec::new(),
            snapshot: SnapshotDto::from(&*state),
        }),
    }
}

fn advance_tick_json(state: &mut GameState) -> String {
    let (event, cues) = state.advance_tick_with_cues();
    serialize(&DispatchResponseDto {
        contract_version: CONTRACT_VERSION,
        ok: true,
        event: Some(EventDto::from(event)),
        error: None,
        cues: cues.into_iter().map(CueDto::from).collect(),
        snapshot: SnapshotDto::from(&*state),
    })
}

const fn tower_archetype_label(archetype: TowerArchetype) -> &'static str {
    match archetype {
        TowerArchetype::Arrow => "arrow",
        TowerArchetype::Cannon => "cannon",
        TowerArchetype::Precision => "precision",
        TowerArchetype::Siege => "siege",
    }
}

const fn raider_archetype_label(archetype: RaiderArchetype) -> &'static str {
    match archetype {
        RaiderArchetype::Basic => "basic",
        RaiderArchetype::Advanced => "advanced",
        RaiderArchetype::Elite => "elite",
        RaiderArchetype::Boss => "boss",
    }
}

const fn armor_label(armor: ArmorClass) -> &'static str {
    match armor {
        ArmorClass::Light => "light",
        ArmorClass::Armored => "armored",
        ArmorClass::Heavy => "heavy",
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
        PersonState::ToSupplyStorage => "to_supply_storage",
        PersonState::ToSupplySite => "to_supply_site",
        PersonState::ToWorkshop => "to_workshop",
        PersonState::Crafting => "crafting",
        PersonState::ToAmmunitionPickup => "to_ammunition_pickup",
        PersonState::ToAmmunitionDelivery => "to_ammunition_delivery",
        PersonState::ToPost => "to_post",
        PersonState::AtPost => "at_post",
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
        GameError::TowerLocked => "tower_locked",
        GameError::NotInScenario => "not_in_scenario",
        GameError::NoTower => "no_tower",
        GameError::NoBuilding => "no_building",
        GameError::NoGate => "no_gate",
        GameError::GateLocked => "gate_locked",
        GameError::RegionUnknown => "region_unknown",
        GameError::RegionNotSecured => "region_not_secured",
        GameError::NotOnFrontier => "not_on_frontier",
        GameError::OutpostExists => "outpost_exists",
        GameError::NothingToExplore => "nothing_to_explore",
        GameError::NoCrewNeeded => "no_crew_needed",
        GameError::CrewTooLarge => "crew_too_large",
        GameError::NoFreeWorker => "no_free_worker",
        GameError::RaidRunning => "raid_running",
        GameError::GateSealsRoute => "gate_seals_route",
        GameError::MaxTowerLevel => "max_tower_level",
        GameError::RaidersStillActive => "raiders_still_active",
        GameError::ScenarioComplete => "scenario_complete",
        GameError::NothingToContinue => "nothing_to_continue",
        GameError::GameOver => "game_over",
    }
}

fn serialize<T: Serialize>(value: &T) -> String {
    serde_json::to_string(value).expect("raid-defense contract DTOs must serialize")
}

#[cfg(test)]
mod playthrough;

#[cfg(test)]
mod tests {
    use super::*;
    use raid_defense_core::STANDARD_RULES;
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
    fn only_live_steps_carry_cues() {
        let mut game = RaidDefenseGame::new(7);
        let placed = game.dispatch(r#"{"type":"place_sawmill","x":5,"z":10}"#);
        assert!(placed.contains(r#""cues":[]"#));
        let mut resumed = RaidDefenseGame::new(7);
        resumed.dispatch(r#"{"type":"place_sawmill","x":5,"z":10}"#);

        let steps = (0..400).map(|_| game.advance_tick()).collect::<Vec<_>>();
        let shown = steps
            .iter()
            .filter(|step| step.contains(r#""cues":[{"type":"harvest","x_milli":"#))
            .count();
        assert!(shown > 1, "workers must have cut wood");
        assert!(!game.snapshot().contains("cues"));

        // A loaded game replays the same steps in one batch and shows nothing.
        resumed.advance_ticks(400);
        assert_eq!(resumed.checksum(), game.checksum());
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

    /// The scenarios the browser offers, as shipped.
    const SCENARIO_FILES: [&str; 5] = [
        include_str!("../../../visualization/src/scenarios/first-settlement.json"),
        include_str!("../../../visualization/src/scenarios/iron-warband.json"),
        include_str!("../../../visualization/src/scenarios/the-horde.json"),
        include_str!("../../../visualization/src/scenarios/the-frontier.json"),
        include_str!("../../../visualization/src/scenarios/the-pass.json"),
    ];

    fn rules_from_json(json: &str) -> GameRules {
        let dto = serde_json::from_str::<ScenarioOptionsDto>(json).expect("scenario should parse");
        let world = dto.world;
        let rules = ScenarioOptions::try_from(dto)
            .expect("scenario should map")
            .into_rules()
            .expect("scenario rules should validate");
        world.map_or(rules, |world| {
            world.apply(rules).expect("world rules should validate")
        })
    }

    #[test]
    fn the_first_scenario_file_equals_the_standard_rules() {
        let mut rules = rules_from_json(SCENARIO_FILES[0]);
        assert!(rules.raids.wave_plan.is_explicit());
        // The scenario adds its raids and objectives; everything else is standard.
        rules.raids.wave_plan = STANDARD_RULES.raids.wave_plan;
        rules.objectives = STANDARD_RULES.objectives;
        assert_eq!(rules, STANDARD_RULES);
    }

    #[test]
    fn every_scenario_file_starts_a_game() {
        for file in SCENARIO_FILES {
            let rules = rules_from_json(file);
            assert!(rules.raids.wave_plan.is_explicit());
            for seed in 0..20 {
                GameState::try_with_rules(seed, rules).expect("scenario should start");
            }
        }
    }

    /// What a sensible player builds in each scenario file, in order.
    const PLANS: [&[Buildable]; 5] = {
        use Buildable::{
            ArrowTower, CannonTower, House, Outpost, PrecisionTower, Sawmill, SiegeTower,
            StorageHouse, Workshop,
        };
        [
            &[
                Sawmill,
                ArrowTower,
                ArrowTower,
                ArrowTower,
                CannonTower,
                ArrowTower,
                Sawmill,
                CannonTower,
                StorageHouse,
                CannonTower,
                ArrowTower,
                CannonTower,
            ],
            &[
                Sawmill,
                ArrowTower,
                ArrowTower,
                CannonTower,
                Sawmill,
                Workshop,
                PrecisionTower,
                PrecisionTower,
                House,
                PrecisionTower,
                CannonTower,
                House,
                PrecisionTower,
            ],
            &[
                Sawmill,
                ArrowTower,
                ArrowTower,
                ArrowTower,
                CannonTower,
                Sawmill,
                SiegeTower,
                CannonTower,
                House,
                House,
                ArrowTower,
                CannonTower,
                SiegeTower,
                CannonTower,
                ArrowTower,
                CannonTower,
            ],
            &[
                Sawmill,
                ArrowTower,
                ArrowTower,
                ArrowTower,
                Outpost,
                Sawmill,
                CannonTower,
                ArrowTower,
                House,
                House,
                Outpost,
                CannonTower,
                Sawmill,
                ArrowTower,
                CannonTower,
                CannonTower,
                ArrowTower,
                CannonTower,
            ],
            &[
                Sawmill,
                ArrowTower,
                ArrowTower,
                ArrowTower,
                CannonTower,
                Sawmill,
                ArrowTower,
                CannonTower,
                House,
                CannonTower,
                ArrowTower,
                House,
                CannonTower,
                CannonTower,
            ],
        ]
    };

    /// Decision 6.1: more land means much more wood, and more to lose.
    #[test]
    fn expanding_trades_wood_for_exposure() {
        let rules = rules_from_json(SCENARIO_FILES[3]);
        let at_home = PLANS[3]
            .iter()
            .copied()
            .filter(|buildable| *buildable != Buildable::Outpost)
            .collect::<Vec<_>>();
        for seed in [1, 7] {
            let expanding = playthrough::play(rules, seed, PLANS[3]);
            let staying = playthrough::play(rules, seed, &at_home);
            assert!(
                expanding.wood_gathered * 2 > staying.wood_gathered * 3
                    && expanding.wood_stolen > staying.wood_stolen,
                "seed {seed}: {expanding:?} against {staying:?}"
            );
        }
    }

    #[test]
    fn every_scenario_file_can_be_won() {
        for (file, plan) in SCENARIO_FILES.into_iter().zip(PLANS) {
            let rules = rules_from_json(file);
            let mut reached = vec![false; usize::from(rules.objectives.objective_count)];
            assert!(!reached.is_empty(), "every scenario has optional goals");
            for seed in [1, 7] {
                let outcome = playthrough::play(rules, seed, plan);
                assert_eq!(
                    outcome.completed_waves,
                    u32::from(rules.raids.wave_plan.wave_count),
                    "seed {seed}: {outcome:?}"
                );
                assert!(outcome.town_health > 0, "seed {seed}: {outcome:?}");
                for (reached, objective) in reached.iter_mut().zip(&outcome.objectives) {
                    *reached |= objective.status == ObjectiveStatus::Achieved;
                }
            }
            assert_eq!(reached, vec![true; reached.len()], "a goal nobody reaches");
        }
    }

    /// A lost raid is a setback and not the end (Decision 1.12): a player who lets
    /// the first raids loot an undefended settlement can still win.
    #[test]
    fn a_bad_start_can_be_recovered() {
        let rules = rules_from_json(SCENARIO_FILES[0]);
        for seed in [1, 7] {
            let careful = playthrough::play(rules, seed, PLANS[0]);
            let late = playthrough::play_from_raid(rules, seed, PLANS[0], 2);
            // The first goal counts the wood that left the map for good.
            let lost = |outcome: &playthrough::Outcome| outcome.objectives[0].progress;
            assert!(lost(&late) > 2 * lost(&careful), "{late:?} {careful:?}");
            assert_eq!(late.completed_waves, 12, "seed {seed}: {late:?}");
            assert!(late.town_health > 0, "seed {seed}: {late:?}");
        }
    }

    /// A scenario's special tools must matter: the same plan with cannons for the
    /// same wood loses at least half as much again to the raiders.
    #[test]
    fn special_towers_pay_off_in_their_scenario() {
        let as_cannons = |buildable: &Buildable| match buildable {
            Buildable::Workshop | Buildable::PrecisionTower => vec![Buildable::CannonTower],
            Buildable::SiegeTower => vec![Buildable::CannonTower; 2],
            other => vec![*other],
        };
        for scenario in [1, 2] {
            let rules = rules_from_json(SCENARIO_FILES[scenario]);
            let plan = PLANS[scenario];
            let cannons = plan.iter().flat_map(as_cannons).collect::<Vec<_>>();
            let stolen = |plan: &[Buildable]| {
                [1, 2, 7]
                    .into_iter()
                    .map(|seed| playthrough::play(rules, seed, plan).wood_stolen)
                    .sum::<u32>()
            };
            let (with, without) = (stolen(plan), stolen(&cannons));
            assert!(
                with * 3 < without * 2,
                "scenario {scenario}: {with} stolen with its towers, {without} without"
            );
        }
    }

    #[test]
    fn edited_scenario_values_reach_the_rules() {
        let mut scenario: Value = serde_json::from_str(SCENARIO_FILES[0]).expect("scenario JSON");
        scenario["world"]["starting_wood"] = 240.into();
        scenario["world"]["raid_rally_ticks"] = 43.into();
        scenario["world"]["automatic_raids"] = false.into();
        scenario["raiders"]["advanced"]["health"] = 75.into();
        scenario["towers"]["precision"]["ammunition_capacity"] = 5.into();
        scenario["roster"] = serde_json::json!(["sawmill", "precision"]);
        scenario["waves"] = serde_json::json!([
            {"groups": [{"archetype": "basic", "count": 2}, {"archetype": "boss", "count": 1}]}
        ]);
        let rules = rules_from_json(&scenario.to_string());
        assert_eq!(rules.economy.starting_wood, 240);
        assert_eq!(rules.cycle.raid_rally_ticks, 43);
        assert!(!rules.cycle.automatic_raids);
        assert_eq!(rules.raids.advanced.health, 75);
        assert_eq!(rules.towers.precision.ammunition_capacity, 5);
        assert_eq!(rules.raids.wave_plan.waves[0].total_raiders(), 3);
        assert!(rules.roster.allows(Buildable::PrecisionTower));
        assert!(!rules.roster.allows(Buildable::ArrowTower));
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
