use super::*;

impl GameState {
    /// Project one entity from whichever components it has.
    pub(super) fn entity_snapshot(&self, entity: EntityId) -> Option<EntitySnapshot> {
        let key = entity_key(entity);
        let transform = *self.transforms.get(key)?;
        let health = self.health.get(key);
        let attack = self.attacks.get(key);
        let storage = self.storage.get(key);
        let producer = self.producers.get(key);
        let building = self.buildings.get(key);
        let tower = self.towers.get(key);
        let person = self.people.get(key);
        let raider = self.raiders.get(key);
        let loot = self.loot.get(key);
        let projectile = self.projectiles.get(key);
        let kind = if let Some(building) = building {
            building.kind.entity_kind()
        } else if person.is_some() {
            EntityKind::Person
        } else if raider.is_some() {
            EntityKind::Raider
        } else if loot.is_some() {
            EntityKind::Loot
        } else {
            projectile?;
            EntityKind::Projectile
        };
        let cell = building
            .map(|building| building.cell)
            .or_else(|| self.movements.get(key).map(|movement| movement.from))
            .unwrap_or_else(|| cell_for_transform(transform));
        let carries_ammunition =
            person.is_some_and(|person| person.cargo_kind == CargoKind::Ammunition);
        let carried = person
            .map(|person| person.cargo)
            .or_else(|| raider.map(|raider| saturating_u16(raider.cargo_wood)))
            .unwrap_or(0);
        let ammunition = self.ammunition_stock(entity);
        let cargo_capacity = person
            .map(|person| person.cargo_capacity)
            .or_else(|| raider.map(|_| saturating_u16(self.raider_wood_steal_amount(entity))));

        Some(EntitySnapshot {
            id: entity,
            kind,
            x_milli: transform.x_milli,
            z_milli: transform.z_milli,
            cell,
            health: health.map_or(0, |health| health.current),
            max_health: health.map_or(0, |health| health.maximum),
            attack_damage: attack
                .map(|attack| attack.damage)
                .or_else(|| projectile.map(|projectile| projectile.damage))
                .unwrap_or(0),
            attack_range_milli: attack.map_or(0, |attack| attack.range_milli),
            tower_archetype: tower
                .map(|tower| tower.archetype)
                .or_else(|| projectile.map(|projectile| projectile.archetype)),
            tower_level: tower.map_or(0, |tower| tower.level),
            upgrade_cost: tower
                .and_then(|tower| self.rules.tower_upgrade_cost(tower.archetype, tower.level)),
            raider_archetype: raider.map(|raider| raider.archetype),
            raider_escaping: raider.is_some_and(|raider| raider.escape.is_some()),
            projectile_target: projectile.map(|projectile| projectile.target),
            stored_wood: storage.map_or(0, |storage| storage.wood),
            wood_capacity: storage.map_or(0, |storage| storage.wood_capacity),
            production_resource: producer.map(|producer| producer.resource),
            production_amount: producer.map_or(0, |producer| producer.amount),
            production_interval_ticks: producer.map_or(0, |producer| producer.interval_ticks),
            production_progress_ticks: producer.map_or(0, |producer| producer.progress_ticks),
            repair_wood_needed: building.map_or(0, |_| self.repair_wood_needed(entity)),
            under_construction: self.is_under_construction(entity),
            active: self.is_active(entity),
            crew_needed: tower.map_or(0, |tower| self.rules.tower(tower.archetype).crew),
            crew_assigned: tower.map_or(0, |_| {
                u16::try_from(self.crew_of(entity).len()).unwrap_or(u16::MAX)
            }),
            crew_present: tower.map_or(0, |_| self.crew_present(entity)),
            ammunition: ammunition.stored,
            ammunition_capacity: ammunition.capacity,
            gate_open: self.gates.get(key).map(|gate| gate.open),
            repair_priority: (building.is_some() && health.is_some())
                .then(|| self.repair_priority(entity)),
            housing_capacity: self.housing.get(key).map_or(0, |housing| housing.capacity),
            person_state: person.map(|person| person.state),
            person_target_entity: person.and_then(|person| person.target_entity),
            cargo_wood: if carries_ammunition { 0 } else { carried },
            cargo_ammunition: if carries_ammunition { carried } else { 0 },
            cargo_capacity: cargo_capacity.unwrap_or(0),
        })
    }

    pub(super) fn tower_entity_at(&self, cell: Cell) -> Option<EntityId> {
        self.buildings.iter().find_map(|(key, building)| {
            if building.kind != BuildingKind::Tower || building.cell != cell {
                return None;
            }
            self.towers
                .get(key)
                .is_some_and(|tower| tower.level > 0)
                .then_some(key_entity(key))
        })
    }

    pub(super) fn cell_has_building(&self, cell: Cell) -> bool {
        self.buildings
            .iter()
            .any(|(_, building)| building.cell == cell && building.kind != BuildingKind::TownHall)
    }

    pub(super) fn unit_uses_cell(&self, cell: Cell) -> bool {
        self.movements
            .iter()
            .any(|(_, movement)| movement.from == cell || movement.to == cell)
    }

    /// Whether raiders could walk from every one of `cells` to the Town Hall.
    pub(super) fn connected_to_town(&self, cells: &[Cell], extra_block: Option<Cell>) -> bool {
        let goals = town_goal_cells();
        cells.iter().all(|cell| {
            self.next_path_step_to_any(*cell, &goals, extra_block)
                .is_some()
        })
    }

    pub(super) fn routes_remain_open(&self, extra_block: Option<Cell>) -> bool {
        let goals = town_goal_cells();
        let entrances = self
            .raid_entrances()
            .into_iter()
            .map(|entrance| entrance.cell)
            .collect::<Vec<_>>();
        self.connected_to_town(&entrances, extra_block)
            && self.raiders.iter().all(|(key, _)| {
                self.movements.get(key).is_some_and(|movement| {
                    self.next_path_step_to_any(movement.from, &goals, extra_block)
                        .is_some()
                })
            })
    }

    pub(super) fn all_sawmills_accessible(
        &self,
        extra_block: Option<Cell>,
        hypothetical_sawmill: Option<Cell>,
    ) -> bool {
        let mut cells = self
            .buildings
            .iter()
            .filter_map(|(_, building)| {
                (building.kind == BuildingKind::Sawmill).then_some(building.cell)
            })
            .collect::<Vec<_>>();
        if let Some(cell) = hypothetical_sawmill {
            cells.push(cell);
        }
        cells.into_iter().all(|cell| {
            let goals = self.pickup_cells_for_sawmill_cell(cell, extra_block);
            !goals.is_empty()
                && self
                    .next_path_step_to_any(town_center(), &goals, extra_block)
                    .is_some()
        })
    }

    /// Whether workers can still reach every unfinished tower once `blocked` is
    /// built. A sealed site could never be finished, and because sites are
    /// served in placement order it would also stall every later one.
    pub(super) fn construction_sites_accessible(&self, blocked: Cell) -> bool {
        self.construction_sites().into_iter().all(|site| {
            self.buildings
                .get(entity_key(site))
                .is_none_or(|building| self.site_reachable_from_town(building.cell, blocked))
        })
    }

    /// Whether a cell next to `site` stays connected to the Town Hall once
    /// `blocked` is built. Reads the town distance field that raider route
    /// validation retains for the same hypothetical topology.
    pub(super) fn site_reachable_from_town(&self, site: Cell, blocked: Cell) -> bool {
        let town = town_goal_cells();
        self.adjacent_walkable_cells(site, Some(blocked))
            .into_iter()
            .any(|cell| {
                self.path_distance_to_any(cell, &town, Some(blocked))
                    .is_some()
            })
    }

    pub(super) fn worker_routes_remain_open(&self, extra_block: Option<Cell>) -> bool {
        self.people.iter().all(|(key, person)| {
            let start = self.movements.get(key).map_or_else(
                || {
                    self.transforms
                        .get(key)
                        .copied()
                        .map_or(town_center(), cell_for_transform)
                },
                |movement| movement.from,
            );
            let goals = match person.state {
                PersonState::IdleAtTownHall => return true,
                // A sheltered person must still be able to leave in the morning.
                PersonState::ToTownHall | PersonState::Sheltered | PersonState::AtPost => {
                    town_goal_cells()
                }
                PersonState::ToPost => self.post_goal_cells(person, extra_block),
                PersonState::ToShelter => person.target_entity.map_or_else(Vec::new, |house| {
                    self.storage_goal_cells(house, extra_block)
                }),
                PersonState::ToForest | PersonState::HarvestingForest => {
                    person.target_entity.map_or_else(Vec::new, |target| {
                        self.buildings
                            .get(entity_key(target))
                            .map_or_else(Vec::new, |building| {
                                self.adjacent_walkable_cells(building.cell, extra_block)
                            })
                    })
                }
                PersonState::ToSawmill | PersonState::ToSawmillPickup => {
                    person.target_entity.map_or_else(Vec::new, |target| {
                        self.sawmill_pickup_cells(target, extra_block)
                    })
                }
                PersonState::ToLoot => person
                    .target_entity
                    .map_or_else(Vec::new, |drop| self.loot_goal_cells(drop, extra_block)),
                PersonState::ToStorage => person.target_entity.map_or_else(Vec::new, |target| {
                    self.storage_goal_cells(target, extra_block)
                }),
                PersonState::ToConstructionStorage
                | PersonState::ToRepairStorage
                | PersonState::ToSupplyStorage => {
                    person.target_entity.map_or_else(Vec::new, |site| {
                        self.nearest_storage_with_wood_for_site(site, start)
                            .map_or_else(Vec::new, |storage| {
                                self.storage_goal_cells(storage, extra_block)
                            })
                    })
                }
                PersonState::ToRepairSite
                | PersonState::Repairing
                | PersonState::ToSupplySite
                | PersonState::ToWorkshop
                | PersonState::Crafting
                | PersonState::ToAmmunitionPickup
                | PersonState::ToAmmunitionDelivery => {
                    person.target_entity.map_or_else(Vec::new, |building| {
                        self.storage_goal_cells(building, extra_block)
                    })
                }
                PersonState::ToConstructionSite => {
                    person.target_entity.map_or_else(Vec::new, |site| {
                        self.construction_goal_cells(site, extra_block)
                    })
                }
            };
            !goals.is_empty()
                && self
                    .next_path_step_to_any(start, &goals, extra_block)
                    .is_some()
        })
    }

    pub(super) fn sawmill_pickup_cells(
        &self,
        entity: EntityId,
        extra_block: Option<Cell>,
    ) -> Vec<Cell> {
        let Some(building) = self.buildings.get(entity_key(entity)) else {
            return Vec::new();
        };
        self.pickup_cells_for_sawmill_cell(building.cell, extra_block)
    }

    pub(super) fn pickup_cells_for_sawmill_cell(
        &self,
        sawmill_cell: Cell,
        extra_block: Option<Cell>,
    ) -> Vec<Cell> {
        self.adjacent_walkable_cells(sawmill_cell, extra_block)
    }
}
