//! Buildings that shape routes: roads, which speed everyone up, and gates, which
//! the player opens and closes while no raid is running.

use super::*;

impl GameState {
    /// Whether a building stops movement through its cell. Roads never do, and
    /// a gate only once it is finished and closed.
    pub(super) fn building_blocks_movement(&self, key: usize, building: &Building) -> bool {
        match building.kind {
            BuildingKind::Road | BuildingKind::TownHall => false,
            BuildingKind::Gate => self.gates.get(key).is_some_and(|gate| !gate.open),
            _ => true,
        }
    }

    pub(super) fn place_road(&mut self, cell: Cell) -> Result<Event, GameError> {
        let cost = self.check_place_road(cell)?;
        let entity = self.found_building(BuildingKind::Road, cell, None);
        self.spend_wood(cost);
        Ok(Event::RoadBuilt {
            entity,
            cell,
            wood_cost: cost,
        })
    }

    /// A road blocks nobody, so people may stand on the tile and no route has to
    /// be checked.
    pub(super) fn check_place_road(&self, cell: Cell) -> Result<u32, GameError> {
        self.require_buildable(Buildable::Road)?;
        self.validate_open_cell(cell)?;
        self.require_secured(cell)?;
        if self.cell_has_building(cell) {
            return Err(GameError::CellOccupied);
        }
        let cost = self.rules.buildings.road.wood_cost;
        self.require_wood(cost)?;
        Ok(cost)
    }

    pub(super) fn place_gate(&mut self, cell: Cell) -> Result<Event, GameError> {
        let cost = self.check_place_gate(cell)?;
        let max_health = self.rules.buildings.gate.max_health;
        let entity = self.found_building(BuildingKind::Gate, cell, Some(max_health));
        self.gates.insert(entity_key(entity), Gate { open: true });
        self.start_construction(entity, cost);
        Ok(Event::GateConstructionStarted {
            entity,
            cell,
            wood_required: cost,
        })
    }

    /// A gate starts open, so only the workers' way to it matters. Closing it is
    /// checked when the player closes it.
    pub(super) fn check_place_gate(&self, cell: Cell) -> Result<u32, GameError> {
        self.require_buildable(Buildable::Gate)?;
        self.validate_build_cell(cell)?;
        let cost = self.rules.buildings.gate.wood_cost;
        self.require_wood(cost)?;
        if !self.site_reachable_from_town(cell, cell) {
            return Err(GameError::PathBlocked);
        }
        Ok(cost)
    }

    pub(super) fn set_gate(&mut self, cell: Cell, open: bool) -> Result<Event, GameError> {
        let entity = self.check_set_gate(cell, open)?;
        self.gates.insert(entity_key(entity), Gate { open });
        self.invalidate_navigation();
        Ok(Event::GateSet { entity, open })
    }

    /// Gates move only by day and during the rally. Once the raid begins they
    /// stay as they are until its last raider is gone, so nobody can be sent
    /// back and forth. A closed gate must leave another way for everyone.
    pub(super) fn check_set_gate(&self, cell: Cell, open: bool) -> Result<EntityId, GameError> {
        if self.town_health() == 0 {
            return Err(GameError::GameOver);
        }
        if !self.cell_exists(cell) {
            return Err(GameError::OutOfBounds);
        }
        self.require_secured(cell)?;
        let entity = self
            .building_at(cell)
            .filter(|entity| self.gates.get(entity_key(*entity)).is_some())
            .filter(|entity| !self.is_under_construction(*entity))
            .ok_or(GameError::NoGate)?;
        if self.is_night() {
            return Err(GameError::GateLocked);
        }
        if open {
            return Ok(entity);
        }
        if self.unit_uses_cell(cell) {
            return Err(GameError::CellOccupied);
        }
        if self.validate_blocking_build(cell, None).is_err()
            || !self.settlement_buildings_accessible(cell)
        {
            return Err(GameError::GateSealsRoute);
        }
        Ok(entity)
    }

    /// Whether workers can still reach every store and House, and all loot, once
    /// `blocked` is closed.
    fn settlement_buildings_accessible(&self, blocked: Cell) -> bool {
        let town = town_goal_cells();
        let reachable = |cells: Vec<Cell>| {
            cells.into_iter().any(|cell| {
                self.path_distance_to_any(cell, &town, Some(blocked))
                    .is_some()
            })
        };
        self.buildings.iter().all(|(_, building)| {
            !matches!(
                building.kind,
                BuildingKind::StorageHouse | BuildingKind::House
            ) || reachable(self.adjacent_walkable_cells(building.cell, Some(blocked)))
        }) && self
            .loot
            .keys()
            .all(|key| reachable(self.loot_goal_cells(key_entity(key), Some(blocked))))
    }
}
