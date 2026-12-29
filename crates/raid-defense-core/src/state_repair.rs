//! Damage to buildings and its repair by workers with real wood.

use super::*;

impl GameState {
    /// The building a player means by `cell`: the Town Hall covers several cells.
    pub(super) fn building_at(&self, cell: Cell) -> Option<EntityId> {
        if is_town_cell(cell) {
            return Some(TOWN_ENTITY);
        }
        self.buildings
            .iter()
            .find_map(|(key, building)| (building.cell == cell).then_some(key_entity(key)))
    }

    /// Surviving buildings that have lost health, in ascending entity order.
    pub(super) fn damaged_buildings(&self) -> Vec<EntityId> {
        let mut damaged = self
            .buildings
            .iter()
            .filter(|(_, building)| self.is_active_building(building))
            .filter_map(|(key, _)| {
                let health = self.health.get(key)?;
                (health.current > 0 && health.current < health.maximum).then_some(key_entity(key))
            })
            .collect::<Vec<_>>();
        damaged.sort_unstable();
        damaged
    }

    pub(super) fn repair_priority(&self, building: EntityId) -> RepairPriority {
        self.repair_priorities
            .get(entity_key(building))
            .copied()
            .unwrap_or_default()
    }

    pub(super) fn health_permille(&self, building: EntityId) -> u32 {
        self.health.get(entity_key(building)).map_or(0, |health| {
            u32::from(health.current) * 1_000 / u32::from(health.maximum.max(1))
        })
    }

    /// Wood that still has to be worked into a building until it is whole.
    pub(super) fn repair_wood_needed(&self, building: EntityId) -> u32 {
        self.health.get(entity_key(building)).map_or(0, |health| {
            u32::from(health.maximum.saturating_sub(health.current))
                .div_ceil(u32::from(self.rules.repairs.health_per_wood))
        })
    }

    /// One tick of repair work. Each finished step uses up one carried wood and
    /// restores a little health; nothing heals without both.
    pub(super) fn work_on_repair(
        &mut self,
        entity: EntityId,
        person: &mut Person,
        report: &mut TickReport,
    ) {
        let key = entity_key(entity);
        let remaining = self.work_ticks.get(key).copied().unwrap_or(0);
        if remaining > 1 {
            self.work_ticks.insert(key, remaining - 1);
            return;
        }
        let building = person.target_entity.unwrap_or(TOWN_ENTITY);
        if person.cargo > 0
            && let Some(health) = self.health.get_mut(entity_key(building))
        {
            let before = health.current;
            health.current = health
                .current
                .saturating_add(self.rules.repairs.health_per_wood)
                .min(health.maximum);
            let restored = health.current - before;
            if restored > 0 {
                person.cargo -= 1;
                report.wood_used_for_repairs = report.wood_used_for_repairs.saturating_add(1);
                report.health_repaired = report.health_repaired.saturating_add(restored);
            }
        }
        if person.cargo > 0 && self.repair_wood_needed(building) > 0 {
            self.work_ticks
                .insert(key, self.rules.repairs.ticks_per_wood);
            return;
        }
        self.work_ticks.remove(key);
        let start = self.person_cell(entity);
        if person.cargo == 0 || !self.carry_wood_onward(entity, person, start) {
            self.send_person_home(entity, person, start);
        }
    }

    pub(super) fn set_repair_priority(
        &mut self,
        cell: Cell,
        priority: RepairPriority,
    ) -> Result<Event, GameError> {
        let entity = self.check_set_repair_priority(cell)?;
        self.repair_priorities.insert(entity_key(entity), priority);
        Ok(Event::RepairPrioritySet { entity, priority })
    }

    pub(super) fn check_set_repair_priority(&self, cell: Cell) -> Result<EntityId, GameError> {
        if self.town_health() == 0 {
            return Err(GameError::GameOver);
        }
        if !self.cell_exists(cell) {
            return Err(GameError::OutOfBounds);
        }
        self.building_at(cell)
            .filter(|entity| self.health.get(entity_key(*entity)).is_some())
            .ok_or(GameError::NoBuilding)
    }

    /// A raider damages the store it loots. The Town Hall is spared: it only
    /// suffers from raiders who find nothing to steal.
    pub(super) fn damage_looted_store(
        &mut self,
        store: EntityId,
        damage: u16,
        report: &mut TickReport,
    ) {
        if store == TOWN_ENTITY {
            return;
        }
        let damage = u32::from(damage) * u32::from(self.rules.raids.loot_damage_percent) / 100;
        self.damage_building(store, saturating_u16(damage), report);
    }

    pub(super) fn damage_building(
        &mut self,
        building: EntityId,
        damage: u16,
        report: &mut TickReport,
    ) {
        let Some(health) = self.health.get_mut(entity_key(building)) else {
            return;
        };
        let taken = damage.min(health.current);
        health.current -= taken;
        report.building_damage = report.building_damage.saturating_add(taken);
        if taken > 0 && health.current == 0 {
            self.destroy_building(building, report);
            report.buildings_destroyed = report.buildings_destroyed.saturating_add(1);
        }
    }

    /// Remove a building from the world. Its stored wood stays on the ground.
    /// People on their way to it notice on their next step.
    fn destroy_building(&mut self, entity: EntityId, report: &mut TickReport) {
        let key = entity_key(entity);
        let Some(building) = self.buildings.remove(key) else {
            return;
        };
        let wood = self.storage.remove(key).map_or(0, |storage| storage.wood);
        self.transforms.remove(key);
        self.health.remove(key);
        self.repair_priorities.remove(key);
        self.towers.remove(key);
        self.attacks.remove(key);
        self.producers.remove(key);
        self.housing.remove(key);
        self.ammunition.remove(key);
        self.alive.remove(key);
        self.under_construction.remove(key);
        self.gates.remove(key);
        self.invalidate_navigation();
        if wood > 0 {
            self.drop_wood(building.cell, wood);
        }
        if building.kind == BuildingKind::Outpost {
            self.lose_region_at(building.cell, report);
        }
    }
}
