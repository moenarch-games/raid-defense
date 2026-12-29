#![forbid(unsafe_code)]

use std::collections::BTreeMap;

use collection_kernels::{SparseMap, SparseSet};

mod default_rules;
mod navigation;
pub mod rules;
mod state_ammunition;
mod state_basic;
mod state_combat;
mod state_crew;
mod state_economy;
mod state_frontier;
mod state_goals;
mod state_jobs;
mod state_logistics;
mod state_loot;
mod state_repair;
mod state_routes;
mod state_snapshot_path;
mod world;

pub use default_rules::STANDARD_RULES;
pub use navigation::WorkCounters;
pub use rules::*;

use state_jobs::JobKind;

pub type EntityId = u32;

// Topology and deterministic representation are engine invariants, not balance knobs.
pub const GRID_WIDTH: i16 = 21;
pub const GRID_HEIGHT: i16 = 21;
/// Extent of the largest possible world: the home map plus one region on its
/// east and one on its south side. Scenarios without a frontier use only the
/// home map; the rest of the grid does not exist for them.
pub const WORLD_WIDTH: i16 = GRID_WIDTH + 12;
pub const WORLD_HEIGHT: i16 = GRID_HEIGHT + 12;
pub const CELL_SCALE: i32 = 1_000;

// Compatibility aliases for callers that use the standard profile. New simulation
// code must read the immutable `GameState::rules()` value instead.
pub const STARTING_WOOD: u32 = STANDARD_RULES.economy.starting_wood;
pub const TOWN_WOOD_CAPACITY: u32 = STANDARD_RULES.economy.town_wood_capacity;
pub const SAWMILL_COST: u32 = STANDARD_RULES.buildings.sawmill.wood_cost;
pub const SAWMILL_OUTPUT: u16 = STANDARD_RULES.economy.sawmill_output;
pub const SAWMILL_INTERVAL_TICKS: u16 = STANDARD_RULES.economy.sawmill_interval_ticks;
pub const SAWMILL_LOCAL_WOOD_CAPACITY: u32 = STANDARD_RULES.economy.sawmill_local_wood_capacity;
pub const STORAGE_HOUSE_COST: u32 = STANDARD_RULES.buildings.storage_house.wood_cost;
pub const STORAGE_HOUSE_WOOD_CAPACITY: u32 = STANDARD_RULES.economy.storage_house_wood_capacity;
pub const ARROW_TOWER_COST: u32 = STANDARD_RULES.towers.arrow.build_cost;
pub const CANNON_TOWER_COST: u32 = STANDARD_RULES.towers.cannon.build_cost;
pub const MAX_TOWER_LEVEL: u8 = STANDARD_RULES.towers.max_level;
pub const HOUSE_UNLOCK_COMPLETED_WAVES: u32 = STANDARD_RULES.buildings.house.unlock_completed_waves;
pub const HOUSE_COST: u32 = STANDARD_RULES.buildings.house.wood_cost;
pub const BASE_POPULATION_CAPACITY: u16 = STANDARD_RULES.population.base_capacity;
pub const HOUSE_POPULATION_CAPACITY: u16 = STANDARD_RULES.buildings.house.population_capacity;
pub const PERSON_CARRY_CAPACITY: u16 = STANDARD_RULES.population.carry_capacity;
pub const PERSON_SPEED_MILLI: u16 = STANDARD_RULES.population.speed_milli;
pub const TOWN_MAX_HEALTH: u16 = STANDARD_RULES.buildings.town_hall.max_health;
pub const DAY_LENGTH_TICKS: u16 = STANDARD_RULES.cycle.day_length_ticks;
pub const RAID_RALLY_TICKS: u16 = STANDARD_RULES.cycle.raid_rally_ticks;

const TOWN_ENTITY: EntityId = 0;

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub struct Cell {
    pub x: i16,
    pub z: i16,
}

impl Cell {
    #[must_use]
    pub const fn new(x: i16, z: i16) -> Self {
        Self { x, z }
    }

    #[must_use]
    pub fn center_x_milli(self) -> i32 {
        i32::from(self.x) * CELL_SCALE + CELL_SCALE / 2
    }

    #[must_use]
    pub fn center_z_milli(self) -> i32 {
        i32::from(self.z) * CELL_SCALE + CELL_SCALE / 2
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Edge {
    North,
    East,
    South,
    West,
}

impl Edge {
    pub const ALL: [Self; 4] = [Self::North, Self::East, Self::South, Self::West];

    #[must_use]
    pub const fn spawn_cell(self) -> Cell {
        match self {
            Self::North => Cell::new(GRID_WIDTH / 2, 0),
            Self::East => Cell::new(GRID_WIDTH - 1, GRID_HEIGHT / 2),
            Self::South => Cell::new(GRID_WIDTH / 2, GRID_HEIGHT - 1),
            Self::West => Cell::new(0, GRID_HEIGHT / 2),
        }
    }
}

/// A gate through which raiders come and go.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Entrance {
    pub edge: Edge,
    pub cell: Cell,
}

impl Entrance {
    #[must_use]
    pub const fn new(edge: Edge, cell: Cell) -> Self {
        Self { edge, cell }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum RegionStatus {
    /// Nobody has been there.
    Unknown,
    /// Surveyed, but not secured.
    Discovered,
    /// Secured by an outpost and usable like the home map.
    Claimed,
    /// The outpost was destroyed. Buildings stand idle until a new one is built.
    Lost,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct Region {
    status: RegionStatus,
    survey_ticks_remaining: u16,
    /// Whether raiders use the region's gates. Stays set after the first claim.
    opened: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ObjectiveStatus {
    Open,
    Achieved,
    Failed,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ObjectiveSnapshot {
    pub kind: ObjectiveRules,
    pub progress: u32,
    pub status: ObjectiveStatus,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct RegionSnapshot {
    pub id: u8,
    pub side: FrontierSide,
    pub status: RegionStatus,
    pub first: Cell,
    pub last: Cell,
    pub survey_ticks_remaining: u16,
    pub explorer: Option<EntityId>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Transform {
    pub x_milli: i32,
    pub z_milli: i32,
}

impl Transform {
    fn at_cell(cell: Cell) -> Self {
        Self {
            x_milli: cell.center_x_milli(),
            z_milli: cell.center_z_milli(),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Health {
    pub current: u16,
    pub maximum: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Attack {
    pub damage: u16,
    pub range_milli: i32,
    pub cooldown_ticks: u8,
    pub cooldown_remaining: u8,
    pub projectile_speed_milli: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ResourceKind {
    Wood,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ResourceStorage {
    pub wood: u32,
    pub wood_capacity: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ResourceProducer {
    pub resource: ResourceKind,
    pub amount: u16,
    pub interval_ticks: u16,
    pub progress_ticks: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Housing {
    pub capacity: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BuildingKind {
    TownHall,
    Tower,
    Sawmill,
    StorageHouse,
    House,
    Forest,
    /// Speeds up everyone who walks on it and blocks nobody.
    Road,
    /// Lets everyone through while open and nobody while closed.
    Gate,
    /// Where workers turn wood into ammunition.
    Workshop,
    /// Secures a frontier region and stores wood there.
    Outpost,
    /// A landmark of the scenario's map. Nothing moves it.
    Rock,
}

impl BuildingKind {
    const fn entity_kind(self) -> EntityKind {
        match self {
            Self::TownHall => EntityKind::TownHall,
            Self::Tower => EntityKind::Tower,
            Self::Sawmill => EntityKind::Sawmill,
            Self::StorageHouse => EntityKind::StorageHouse,
            Self::House => EntityKind::House,
            Self::Forest => EntityKind::Forest,
            Self::Road => EntityKind::Road,
            Self::Gate => EntityKind::Gate,
            Self::Workshop => EntityKind::Workshop,
            Self::Outpost => EntityKind::Outpost,
            Self::Rock => EntityKind::Rock,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Building {
    pub kind: BuildingKind,
    pub cell: Cell,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TowerArchetype {
    Arrow,
    Cannon,
    /// Heavy single shots from its own magazine, against armored elites and
    /// bosses.
    Precision,
    /// Area damage against groups. Needs a crew of workers inside to fire.
    Siege,
}

impl TowerArchetype {
    pub const ALL: [Self; 4] = [Self::Arrow, Self::Cannon, Self::Precision, Self::Siege];
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Tower {
    pub archetype: TowerArchetype,
    /// Level zero is an authoritative construction site. It becomes active only
    /// after workers have delivered the full build cost to the site.
    pub level: u8,
}

/// Ammunition in a workshop or in the magazine of one tower.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct AmmunitionStock {
    pub stored: u16,
    pub capacity: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Gate {
    pub open: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct TowerStats {
    pub damage: u16,
    pub range_milli: i32,
    pub cooldown_ticks: u8,
    pub projectile_speed_milli: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Raider {
    pub archetype: RaiderArchetype,
    pub edge: Edge,
    pub target_storage: EntityId,
    /// Stolen wood on its back. It counts as lost only once it leaves the map.
    pub cargo_wood: u32,
    /// The gate it is running to with its loot, once it has given up stealing.
    pub escape: Option<Cell>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct WaveSchedule {
    remaining_raiders: u16,
    spawn_ticks_remaining: u16,
    wave: WaveRules,
    group_index: u8,
    remaining_in_group: u16,
}

impl Default for WaveSchedule {
    fn default() -> Self {
        Self {
            remaining_raiders: 0,
            spawn_ticks_remaining: 0,
            wave: WaveRules::EMPTY,
            group_index: 0,
            remaining_in_group: 0,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Movement {
    pub from: Cell,
    pub to: Cell,
    pub progress_milli: u16,
    pub speed_milli: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Projectile {
    pub target: EntityId,
    pub damage: u16,
    pub speed_milli: u16,
    pub archetype: TowerArchetype,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PersonState {
    IdleAtTownHall,
    ToForest,
    HarvestingForest,
    ToSawmill,
    ToSawmillPickup,
    ToStorage,
    ToConstructionStorage,
    ToConstructionSite,
    ToTownHall,
    /// Walking to the completed House in `target_entity` for the coming raid.
    ToShelter,
    /// Fetching wood to repair the building in `target_entity`.
    ToRepairStorage,
    ToRepairSite,
    Repairing,
    /// Fetching wood for the workshop in `target_entity`.
    ToSupplyStorage,
    ToSupplySite,
    /// Walking to the workshop in `target_entity` to make ammunition.
    ToWorkshop,
    Crafting,
    /// Fetching ammunition for the tower in `target_entity`.
    ToAmmunitionPickup,
    ToAmmunitionDelivery,
    /// Walking to the place of a standing duty.
    ToPost,
    /// Inside the building of a standing duty, by day and by night.
    AtPost,
    /// Walking to dropped loot in `target_entity` to bring it back.
    ToLoot,
    /// Inside the building in `target_entity` until a job is available again.
    Sheltered,
}

/// When people repair a damaged building, compared with their other work.
#[derive(Clone, Copy, Debug, Default, Eq, Ord, PartialEq, PartialOrd)]
pub enum RepairPriority {
    /// Before anything else.
    High,
    /// After construction, before gathering and hauling.
    #[default]
    Normal,
    /// Only when there is nothing else to do.
    Low,
}

/// What a person carries. Raw wood must pass through a Sawmill before any
/// settlement storage or construction site accepts it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CargoKind {
    RawWood,
    Wood,
    Ammunition,
}

/// A task the player gave someone until further notice. It takes them out of
/// the ordinary economy.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Duty {
    /// Operating a tower.
    Crew(EntityId),
    /// Surveying a frontier region.
    Explore(u8),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Person {
    pub state: PersonState,
    pub duty: Option<Duty>,
    pub target_entity: Option<EntityId>,
    pub cargo_kind: CargoKind,
    pub cargo: u16,
    pub cargo_capacity: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Command {
    PlaceTower {
        x: i16,
        z: i16,
        archetype: TowerArchetype,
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
    /// Go on with ever larger raids after the scenario has been won.
    ContinueEndless,
    /// Send a worker to survey a frontier region.
    ExploreRegion {
        region: u8,
    },
    PlaceOutpost {
        x: i16,
        z: i16,
    },
    /// Order how many workers operate a tower.
    SetTowerCrew {
        x: i16,
        z: i16,
        crew: u16,
    },
    SetRepairPriority {
        x: i16,
        z: i16,
        priority: RepairPriority,
    },
    StartWave,
    AdvanceTick,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Event {
    TowerConstructionStarted {
        entity: EntityId,
        cell: Cell,
        archetype: TowerArchetype,
        wood_required: u32,
    },
    SawmillBuilt {
        entity: EntityId,
        cell: Cell,
        wood_cost: u32,
    },
    StorageHouseBuilt {
        entity: EntityId,
        cell: Cell,
        wood_cost: u32,
        wood_capacity: u32,
    },
    HouseBuilt {
        entity: EntityId,
        cell: Cell,
        wood_cost: u32,
        people_added: u16,
        population_capacity: u16,
    },
    RoadBuilt {
        entity: EntityId,
        cell: Cell,
        wood_cost: u32,
    },
    GateConstructionStarted {
        entity: EntityId,
        cell: Cell,
        wood_required: u32,
    },
    WorkshopBuilt {
        entity: EntityId,
        cell: Cell,
        wood_cost: u32,
    },
    GateSet {
        entity: EntityId,
        open: bool,
    },
    TowerUpgraded {
        entity: EntityId,
        archetype: TowerArchetype,
        level: u8,
        wood_cost: u32,
    },
    EndlessStarted {
        after_wave: u32,
    },
    ExpeditionStarted {
        region: u8,
        explorer: EntityId,
    },
    OutpostStarted {
        entity: EntityId,
        cell: Cell,
        wood_required: u32,
    },
    TowerCrewSet {
        entity: EntityId,
        crew: u16,
    },
    RepairPrioritySet {
        entity: EntityId,
        priority: RepairPriority,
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
        /// Wood cut by people at forests during this tick.
        wood_produced: u16,
        wood_picked_up: u16,
        wood_delivered: u16,
        towers_completed: u16,
        /// Finished building sites other than towers.
        buildings_completed: u16,
        wood_stolen: u16,
        /// Stolen wood that left the map for good.
        wood_escaped: u16,
        /// Stolen wood dropped by raiders killed on their way out.
        wood_dropped: u16,
        /// Dropped wood picked up again by workers.
        wood_recovered: u16,
        wood_used_for_repairs: u16,
        health_repaired: u16,
        /// Damage to buildings other than the Town Hall.
        building_damage: u16,
        buildings_destroyed: u16,
        ammunition_made: u16,
        /// Ammunition that arrived in the magazine of a tower.
        ammunition_delivered: u16,
        regions_discovered: u16,
        regions_claimed: u16,
        regions_lost: u16,
        town_damage: u16,
        completed_wave: Option<u32>,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum GameError {
    OutOfBounds,
    CellOccupied,
    ProtectedCell,
    PathBlocked,
    InsufficientWood,
    NoForestInRange,
    HouseLocked,
    /// The tower needs more completed waves.
    TowerLocked,
    /// The scenario does not offer this building.
    NotInScenario,
    NoTower,
    NoBuilding,
    NoGate,
    /// The land has to be explored first.
    RegionUnknown,
    /// The land has to be secured by an outpost first.
    RegionNotSecured,
    /// Outposts belong into a frontier region.
    NotOnFrontier,
    OutpostExists,
    /// The region is known already, or someone is on the way.
    NothingToExplore,
    NoCrewNeeded,
    CrewTooLarge,
    /// Not enough workers without a load or another duty can reach the place.
    NoFreeWorker,
    /// Workers take no new duties while raiders are on the map.
    RaidRunning,
    /// Gates cannot be moved while a raid is running.
    GateLocked,
    /// Closing the gate would leave raiders or workers without a way.
    GateSealsRoute,
    MaxTowerLevel,
    RaidersStillActive,
    ScenarioComplete,
    /// The scenario is not won yet, or the endless raids have begun already.
    NothingToContinue,
    GameOver,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum EntityKind {
    TownHall,
    Tower,
    Sawmill,
    StorageHouse,
    House,
    Forest,
    Road,
    Gate,
    Workshop,
    Outpost,
    Rock,
    Person,
    Raider,
    Projectile,
    /// Wood dropped by a killed raider, waiting for a worker.
    Loot,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct EntitySnapshot {
    pub id: EntityId,
    pub kind: EntityKind,
    pub x_milli: i32,
    pub z_milli: i32,
    pub cell: Cell,
    pub health: u16,
    pub max_health: u16,
    pub attack_damage: u16,
    pub attack_range_milli: i32,
    pub tower_archetype: Option<TowerArchetype>,
    pub tower_level: u8,
    pub upgrade_cost: Option<u32>,
    pub raider_archetype: Option<RaiderArchetype>,
    pub raider_escaping: bool,
    pub projectile_target: Option<EntityId>,
    pub stored_wood: u32,
    pub wood_capacity: u32,
    pub production_resource: Option<ResourceKind>,
    pub production_amount: u16,
    pub production_interval_ticks: u16,
    pub production_progress_ticks: u16,
    /// Set for every building that can be damaged and repaired.
    pub under_construction: bool,
    /// False for buildings and forests in land that is not secured.
    pub active: bool,
    /// Workers a tower needs, has been given, and has inside.
    pub crew_needed: u16,
    pub crew_assigned: u16,
    pub crew_present: u16,
    /// Ammunition in a workshop or tower.
    pub ammunition: u16,
    pub ammunition_capacity: u16,
    pub gate_open: Option<bool>,
    pub repair_priority: Option<RepairPriority>,
    pub repair_wood_needed: u32,
    pub housing_capacity: u16,
    pub person_state: Option<PersonState>,
    pub person_target_entity: Option<EntityId>,
    pub cargo_wood: u16,
    pub cargo_ammunition: u16,
    pub cargo_capacity: u16,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GameSnapshot {
    pub seed: u64,
    pub tick: u64,
    pub wood: u32,
    pub wood_capacity: u32,
    pub wave: u32,
    pub completed_waves: u32,
    pub people: u16,
    pub population_capacity: u16,
    pub houses_unlocked: bool,
    pub town_health: u16,
    pub town_max_health: u16,
    pub grid_width: i16,
    pub grid_height: i16,
    /// Gates that raiders come through now.
    pub entrances: Vec<Entrance>,
    pub regions: Vec<RegionSnapshot>,
    /// Raids in the scenario; zero when the game has no last raid.
    pub scenario_waves: u32,
    pub won: bool,
    pub endless: bool,
    pub objectives: Vec<ObjectiveSnapshot>,
    pub entities: Vec<EntitySnapshot>,
}

/// Something that happened at a place during one step and that a player should see.
///
/// Cues are for display only. They are handed to the caller of the step and never
/// kept, so they are no part of the state, its checksum or a replay.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TickCue {
    /// A worker took wood out of the forest standing here.
    Harvest { at: Transform },
    /// A shot of this kind of tower hit here.
    Impact {
        archetype: TowerArchetype,
        at: Transform,
    },
}

/// What one simulation step did, collected by the systems that ran.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
struct TickReport {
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
    cues: Vec<TickCue>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GameState {
    seed: u64,
    rules: GameRules,
    tick: u64,
    wave: u32,
    completed_waves: u32,
    day_ticks_remaining: u16,
    raid_rally_ticks_remaining: u16,
    wave_schedule: WaveSchedule,
    next_entity: EntityId,
    transforms: SparseMap<Transform>,
    health: SparseMap<Health>,
    attacks: SparseMap<Attack>,
    buildings: SparseMap<Building>,
    towers: SparseMap<Tower>,
    raiders: SparseMap<Raider>,
    movements: SparseMap<Movement>,
    projectiles: SparseMap<Projectile>,
    storage: SparseMap<ResourceStorage>,
    producers: SparseMap<ResourceProducer>,
    /// Cell of dropped loot; the amount is in `storage`.
    loot: SparseMap<Cell>,
    housing: SparseMap<Housing>,
    /// Buildings that wait for their wood; the delivered part is in `storage`.
    under_construction: SparseMap<()>,
    gates: SparseMap<Gate>,
    ammunition: SparseMap<AmmunitionStock>,
    regions: Vec<Region>,
    endless: bool,
    /// Which objectives were met, fixed when the scenario was won.
    settled_objectives: Option<[bool; MAX_OBJECTIVES]>,
    /// What the objectives depend on, up to the victory.
    wood_lost: u32,
    most_wood: u32,
    lowest_town_health: u16,
    /// Only buildings whose priority the player has changed.
    repair_priorities: SparseMap<RepairPriority>,
    people: SparseMap<Person>,
    work_ticks: SparseMap<u16>,
    forest_regrowth_ready_tick: BTreeMap<EntityId, u64>,
    alive: SparseSet,
    /// Retained navigation and work counters; never authoritative.
    instrumentation: navigation::Instrumentation,
}

include!("helpers.rs");
include!("core_tests.rs");
