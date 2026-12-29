//! Ammunition: made from wood by workers, carried by hand to each tower that
//! needs it, and used up shot by shot.
//!
//! wood in a workshop -> ammunition in its stock -> worker cargo -> the
//! magazine of one tower -> a shot. Every step moves or consumes real amounts;
//! there is no shared pool.

use super::*;

impl GameState {
    pub(super) fn place_workshop(&mut self, cell: Cell) -> Result<Event, GameError> {
        let cost = self.check_place_workshop(cell)?;
        let rules = self.rules.buildings.workshop;
        let entity = self.found_building(BuildingKind::Workshop, cell, Some(rules.max_health));
        self.storage.insert(
            entity_key(entity),
            ResourceStorage {
                wood: 0,
                wood_capacity: rules.wood_capacity,
            },
        );
        self.ammunition.insert(
            entity_key(entity),
            AmmunitionStock {
                stored: 0,
                capacity: rules.ammunition_capacity,
            },
        );
        self.spend_wood(cost);
        Ok(Event::WorkshopBuilt {
            entity,
            cell,
            wood_cost: cost,
        })
    }

    pub(super) fn check_place_workshop(&self, cell: Cell) -> Result<u32, GameError> {
        self.require_buildable(Buildable::Workshop)?;
        self.validate_build_cell(cell)?;
        let cost = self.rules.buildings.workshop.wood_cost;
        self.require_wood(cost)?;
        self.validate_blocking_build(cell, None)?;
        if !self.site_reachable_from_town(cell, cell) {
            return Err(GameError::PathBlocked);
        }
        Ok(cost)
    }

    fn ammunition_holders(&self, kind: BuildingKind) -> Vec<EntityId> {
        let mut holders = self
            .ammunition
            .keys()
            .filter(|key| {
                self.buildings.get(*key).is_some_and(|building| {
                    building.kind == kind && self.is_active_building(building)
                })
            })
            .map(key_entity)
            .collect::<Vec<_>>();
        holders.sort_unstable();
        holders
    }

    pub(super) fn workshops(&self) -> Vec<EntityId> {
        self.ammunition_holders(BuildingKind::Workshop)
    }

    /// Finished towers with a magazine.
    pub(super) fn ammunition_towers(&self) -> Vec<EntityId> {
        self.ammunition_holders(BuildingKind::Tower)
    }

    pub(super) fn ammunition_stock(&self, entity: EntityId) -> AmmunitionStock {
        self.ammunition
            .get(entity_key(entity))
            .copied()
            .unwrap_or(AmmunitionStock {
                stored: 0,
                capacity: 0,
            })
    }

    /// Room left in a stock.
    pub(super) fn ammunition_needed(&self, entity: EntityId) -> u16 {
        let stock = self.ammunition_stock(entity);
        stock.capacity.saturating_sub(stock.stored)
    }

    /// Whether a workshop has the wood and the room for another batch.
    pub(super) fn can_craft(&self, workshop: EntityId) -> bool {
        let rules = self.rules.buildings.workshop;
        self.ammunition_needed(workshop) >= rules.ammunition_per_batch
            && self
                .storage
                .get(entity_key(workshop))
                .is_some_and(|storage| storage.wood >= rules.wood_per_batch)
    }

    /// Wood a workshop can still use before its stock is full.
    pub(super) fn workshop_wood_needed(&self, workshop: EntityId) -> u32 {
        if self.ammunition_needed(workshop) < self.rules.buildings.workshop.ammunition_per_batch {
            return 0;
        }
        self.construction_remaining(workshop)
    }

    /// One tick of work at a workshop. The wood turns into ammunition only when
    /// the batch is finished.
    pub(super) fn work_on_batch(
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
        let rules = self.rules.buildings.workshop;
        let workshop = person.target_entity.unwrap_or(TOWN_ENTITY);
        if self.can_craft(workshop) {
            let used = self.take_wood_at(workshop, rules.wood_per_batch);
            debug_assert_eq!(used, rules.wood_per_batch);
            self.add_ammunition(workshop, rules.ammunition_per_batch);
            report.ammunition_made = report
                .ammunition_made
                .saturating_add(rules.ammunition_per_batch);
        }
        if self.can_craft(workshop) {
            self.work_ticks.insert(key, rules.ticks_per_batch);
            return;
        }
        self.work_ticks.remove(key);
        let start = self.person_cell(entity);
        self.send_person_home(entity, person, start);
    }

    fn add_ammunition(&mut self, entity: EntityId, amount: u16) {
        if let Some(stock) = self.ammunition.get_mut(entity_key(entity)) {
            stock.stored = stock.stored.saturating_add(amount);
        }
    }

    pub(super) fn take_ammunition(&mut self, entity: EntityId, amount: u16) -> u16 {
        let Some(stock) = self.ammunition.get_mut(entity_key(entity)) else {
            return 0;
        };
        let taken = stock.stored.min(amount);
        stock.stored -= taken;
        taken
    }

    /// Nearest reachable workshop with finished ammunition, ties by entity id.
    pub(super) fn nearest_stocked_workshop(&self, start: Cell) -> Option<EntityId> {
        self.workshops()
            .into_iter()
            .filter(|workshop| self.ammunition_stock(*workshop).stored > 0)
            .filter_map(|workshop| {
                self.examine_candidate();
                let goals = self.storage_goal_cells(workshop, None);
                Some((self.path_distance_to_any(start, &goals, None)?, workshop))
            })
            .min()
            .map(|(_, workshop)| workshop)
    }

    /// Someone on an ammunition run reached a cell of their route.
    pub(super) fn advance_ammunition_run(
        &mut self,
        entity: EntityId,
        person: &mut Person,
        reached: Cell,
        report: &mut TickReport,
    ) {
        let tower = person.target_entity.unwrap_or(TOWN_ENTITY);
        if person.state == PersonState::ToAmmunitionPickup {
            let Some(workshop) = self.nearest_stocked_workshop(reached) else {
                self.send_person_home(entity, person, reached);
                return;
            };
            let goals = self.storage_goal_cells(workshop, None);
            if !goals.contains(&reached) {
                self.route_person_to_goals(entity, reached, &goals);
                return;
            }
            let load = self
                .rules
                .buildings
                .workshop
                .ammunition_per_trip
                .min(self.ammunition_needed(tower));
            person.cargo = self.take_ammunition(workshop, load);
            person.cargo_kind = CargoKind::Ammunition;
            if person.cargo == 0 {
                self.send_person_home(entity, person, reached);
                return;
            }
            person.state = PersonState::ToAmmunitionDelivery;
            let goals = self.storage_goal_cells(tower, None);
            self.route_person_to_goals(entity, reached, &goals);
            return;
        }

        let goals = self.storage_goal_cells(tower, None);
        if !goals.contains(&reached) {
            self.route_person_to_goals(entity, reached, &goals);
            return;
        }
        // A workshop always takes its ammunition back, even beyond the stock at
        // which it stops making more. A magazine only takes what fits.
        let returned = self
            .buildings
            .get(entity_key(tower))
            .is_some_and(|building| building.kind == BuildingKind::Workshop);
        let accepted = if returned {
            person.cargo
        } else {
            person.cargo.min(self.ammunition_needed(tower))
        };
        self.add_ammunition(tower, accepted);
        person.cargo -= accepted;
        if !returned {
            report.ammunition_delivered = report.ammunition_delivered.saturating_add(accepted);
        }
        if person.cargo == 0 || !self.carry_ammunition_onward(entity, person, reached) {
            self.send_person_home(entity, person, reached);
        }
    }

    /// Take carried ammunition to the emptiest tower that needs some, otherwise
    /// back to a workshop.
    pub(super) fn carry_ammunition_onward(
        &mut self,
        entity: EntityId,
        person: &mut Person,
        start: Cell,
    ) -> bool {
        let hungry = self
            .ammunition_towers()
            .into_iter()
            .filter(|tower| self.ammunition_needed(*tower) > 0)
            .map(|tower| (self.ammunition_stock(tower).stored, tower))
            .min()
            .map(|(_, tower)| tower);
        for target in hungry.into_iter().chain(self.workshops()) {
            let goals = self.storage_goal_cells(target, None);
            if self.path_distance_to_any(start, &goals, None).is_some() {
                person.state = PersonState::ToAmmunitionDelivery;
                person.target_entity = Some(target);
                self.route_person_to_goals(entity, start, &goals);
                return true;
            }
        }
        false
    }
}
