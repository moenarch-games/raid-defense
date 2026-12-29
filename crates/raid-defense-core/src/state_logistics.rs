use super::*;

impl GameState {
    pub(super) fn run_person_logistics_system(&mut self, report: &mut TickReport) {
        if !self.is_rallying() {
            self.assign_idle_people();
        }

        let mut person_ids = self.people.keys().map(key_entity).collect::<Vec<_>>();
        person_ids.sort_unstable();
        for entity in person_ids {
            let Some(mut person) = self.people.get(entity_key(entity)).copied() else {
                continue;
            };
            if self.release_from_missing_target(entity, person) {
                continue;
            }
            if matches!(
                person.state,
                PersonState::IdleAtTownHall | PersonState::Sheltered
            ) {
                continue;
            }

            if person.state == PersonState::HarvestingForest {
                let remaining = self
                    .work_ticks
                    .get(entity_key(entity))
                    .copied()
                    .unwrap_or(0);
                if remaining > 1 {
                    self.work_ticks.insert(entity_key(entity), remaining - 1);
                    continue;
                }
                self.work_ticks.remove(entity_key(entity));

                let Some(forest) = person.target_entity else {
                    let start = self.person_cell(entity);
                    self.send_person_home(entity, &mut person, start);
                    self.people.insert(entity_key(entity), person);
                    continue;
                };
                let amount =
                    u32::from(person.cargo_capacity.min(self.rules.economy.sawmill_output));
                let gathered = self.take_wood_at(forest, amount);
                let gathered_u16 = u16::try_from(gathered).unwrap_or(u16::MAX);
                if gathered_u16 == 0 {
                    let start = self.person_cell(entity);
                    self.send_person_home(entity, &mut person, start);
                    self.people.insert(entity_key(entity), person);
                    continue;
                }

                person.cargo = gathered_u16;
                person.cargo_kind = CargoKind::RawWood;
                report.wood_produced = report.wood_produced.saturating_add(gathered_u16);
                let start = self.person_cell(entity);
                let sawmill = self
                    .nearest_sawmill_with_capacity(start)
                    .or_else(|| self.nearest_sawmill(start));
                if let Some(sawmill) = sawmill {
                    person.state = PersonState::ToSawmill;
                    person.target_entity = Some(sawmill);
                    self.route_person_to_goals(
                        entity,
                        start,
                        &self.sawmill_pickup_cells(sawmill, None),
                    );
                } else {
                    // A sawmill was required before the forestry job was assigned. If it
                    // disappears from consideration, keep the worker and cargo fail-closed
                    // rather than teleporting raw wood into settlement storage.
                    self.movements.remove(entity_key(entity));
                }
                self.people.insert(entity_key(entity), person);
                continue;
            }

            let Some(reached) = self.step_person(entity, person) else {
                continue;
            };

            match person.state {
                PersonState::IdleAtTownHall | PersonState::Sheltered => {}
                PersonState::ToForest => {
                    let Some(target) = person.target_entity else {
                        self.send_person_home(entity, &mut person, reached);
                        self.people.insert(entity_key(entity), person);
                        continue;
                    };
                    let goals = self.forest_goal_cells(target, None);
                    if goals.contains(&reached) {
                        person.state = PersonState::HarvestingForest;
                        self.movements.remove(entity_key(entity));
                        self.work_ticks.insert(
                            entity_key(entity),
                            self.rules.economy.sawmill_interval_ticks,
                        );
                    } else {
                        self.route_person_to_goals(entity, reached, &goals);
                    }
                }
                PersonState::HarvestingForest => {
                    unreachable!("harvesting is handled before movement")
                }
                PersonState::ToSawmill => {
                    let Some(target) = person.target_entity else {
                        self.movements.remove(entity_key(entity));
                        self.people.insert(entity_key(entity), person);
                        continue;
                    };
                    let goals = self.sawmill_pickup_cells(target, None);
                    if goals.contains(&reached) {
                        let delivered = self.store_wood_at(target, u32::from(person.cargo));
                        let delivered_u16 = u16::try_from(delivered).unwrap_or(u16::MAX);
                        person.cargo = person.cargo.saturating_sub(delivered_u16);
                        report.wood_delivered = report.wood_delivered.saturating_add(delivered_u16);
                        if person.cargo == 0 {
                            self.send_person_home(entity, &mut person, reached);
                        } else if let Some(next_sawmill) =
                            self.nearest_sawmill_with_capacity(reached)
                        {
                            person.target_entity = Some(next_sawmill);
                            self.route_person_to_goals(
                                entity,
                                reached,
                                &self.sawmill_pickup_cells(next_sawmill, None),
                            );
                        } else {
                            // Keep raw cargo at the sawmill until local capacity opens.
                            self.movements.remove(entity_key(entity));
                        }
                    } else {
                        self.route_person_to_goals(entity, reached, &goals);
                    }
                }
                PersonState::ToSawmillPickup => {
                    let Some(target) = person.target_entity else {
                        self.send_person_home(entity, &mut person, reached);
                        self.people.insert(entity_key(entity), person);
                        continue;
                    };
                    let goals = self.sawmill_pickup_cells(target, None);
                    if goals.contains(&reached) {
                        let pickup = self.take_sawmill_wood(target, person.cargo_capacity);
                        person.cargo = pickup;
                        person.cargo_kind = CargoKind::Wood;
                        report.wood_picked_up = report.wood_picked_up.saturating_add(pickup);
                        if pickup == 0 || !self.carry_wood_onward(entity, &mut person, reached) {
                            self.send_person_home(entity, &mut person, reached);
                        }
                    } else {
                        self.route_person_to_goals(entity, reached, &goals);
                    }
                }
                PersonState::ToStorage => {
                    let Some(target) = person.target_entity else {
                        self.send_person_home(entity, &mut person, reached);
                        self.people.insert(entity_key(entity), person);
                        continue;
                    };
                    let goals = self.storage_goal_cells(target, None);
                    if goals.contains(&reached) {
                        let delivered = self.store_wood_at(target, u32::from(person.cargo));
                        let delivered_u16 = u16::try_from(delivered).unwrap_or(u16::MAX);
                        person.cargo = person.cargo.saturating_sub(delivered_u16);
                        report.wood_delivered = report.wood_delivered.saturating_add(delivered_u16);
                        if person.cargo == 0
                            || !self.carry_wood_onward(entity, &mut person, reached)
                        {
                            self.send_person_home(entity, &mut person, reached);
                        }
                    } else {
                        self.route_person_to_goals(entity, reached, &goals);
                    }
                }
                PersonState::ToConstructionStorage => {
                    let Some(site) = person.target_entity else {
                        self.send_person_home(entity, &mut person, reached);
                        self.people.insert(entity_key(entity), person);
                        continue;
                    };
                    let Some(source) = self.nearest_storage_with_wood_for_site(site, reached)
                    else {
                        self.send_person_home(entity, &mut person, reached);
                        self.people.insert(entity_key(entity), person);
                        continue;
                    };
                    let source_goals = self.storage_goal_cells(source, None);
                    if source_goals.contains(&reached) {
                        let remaining = self.construction_remaining(site);
                        let pickup_limit = u32::from(person.cargo_capacity).min(remaining);
                        let pickup = self.take_wood_at(source, pickup_limit);
                        let pickup_u16 = u16::try_from(pickup).unwrap_or(u16::MAX);
                        person.cargo = pickup_u16;
                        person.cargo_kind = CargoKind::Wood;
                        report.wood_picked_up = report.wood_picked_up.saturating_add(pickup_u16);
                        if pickup_u16 == 0 {
                            self.send_person_home(entity, &mut person, reached);
                        } else {
                            person.state = PersonState::ToConstructionSite;
                            person.target_entity = Some(site);
                            let goals = self.construction_goal_cells(site, None);
                            self.route_person_to_goals(entity, reached, &goals);
                        }
                    } else {
                        self.route_person_to_goals(entity, reached, &source_goals);
                    }
                }
                PersonState::ToConstructionSite => {
                    let Some(site) = person.target_entity else {
                        self.send_person_home(entity, &mut person, reached);
                        self.people.insert(entity_key(entity), person);
                        continue;
                    };
                    let goals = self.construction_goal_cells(site, None);
                    if goals.contains(&reached) {
                        let delivered = self.deliver_construction_wood(site, person.cargo);
                        person.cargo = person.cargo.saturating_sub(delivered);
                        if self.complete_construction_if_ready(site) {
                            report.towers_completed = report.towers_completed.saturating_add(1);
                        }
                        self.send_person_home(entity, &mut person, reached);
                    } else {
                        self.route_person_to_goals(entity, reached, &goals);
                    }
                }
                PersonState::ToTownHall => {
                    if is_town_cell(reached) {
                        if person.cargo > 0 && person.cargo_kind == CargoKind::Wood {
                            let delivered =
                                self.store_wood_at(TOWN_ENTITY, u32::from(person.cargo));
                            let delivered_u16 = u16::try_from(delivered).unwrap_or(u16::MAX);
                            person.cargo = person.cargo.saturating_sub(delivered_u16);
                            report.wood_delivered =
                                report.wood_delivered.saturating_add(delivered_u16);
                        }
                        if person.cargo == 0 {
                            person.state = PersonState::IdleAtTownHall;
                            person.target_entity = None;
                            self.movements.remove(entity_key(entity));
                        } else if self.is_rallying() {
                            self.enter_shelter(entity, &mut person, TOWN_ENTITY);
                        } else if !self.carry_cargo_onward(entity, &mut person, reached) {
                            // Nothing can take the cargo yet; ask again on arrival.
                            self.movements.remove(entity_key(entity));
                        }
                    } else {
                        self.route_person_to_goals(entity, reached, &town_goal_cells());
                    }
                }
                PersonState::ToShelter => self.advance_retreat(entity, &mut person, reached),
                PersonState::ToLoot => {
                    let Some(drop) = person.target_entity else {
                        self.send_person_home(entity, &mut person, reached);
                        self.people.insert(entity_key(entity), person);
                        continue;
                    };
                    let goals = self.loot_goal_cells(drop, None);
                    if goals.contains(&reached) {
                        let taken = self.take_loot(drop, person.cargo_capacity);
                        person.cargo = taken;
                        person.cargo_kind = CargoKind::Wood;
                        report.wood_recovered = report.wood_recovered.saturating_add(taken);
                        if taken == 0 || !self.carry_wood_onward(entity, &mut person, reached) {
                            self.send_person_home(entity, &mut person, reached);
                        }
                    } else {
                        self.route_person_to_goals(entity, reached, &goals);
                    }
                }
            }
            self.people.insert(entity_key(entity), person);
        }
    }

    /// Give people whose destination no longer exists something else to do. They
    /// keep their cargo.
    fn release_from_missing_target(&mut self, entity: EntityId, mut person: Person) -> bool {
        if person
            .target_entity
            .is_none_or(|target| self.alive.contains(entity_key(target)))
        {
            return false;
        }
        let start = self.person_cell(entity);
        person.target_entity = None;
        self.work_ticks.remove(entity_key(entity));
        if person.cargo == 0 || !self.carry_cargo_onward(entity, &mut person, start) {
            self.send_person_home(entity, &mut person, start);
        }
        self.people.insert(entity_key(entity), person);
        true
    }

    /// Move a person along their route. Returns the cell they just reached, or
    /// `None` while they are between cells or have no route yet.
    fn step_person(&mut self, entity: EntityId, person: Person) -> Option<Cell> {
        let Some(mut movement) = self.movements.get(entity_key(entity)).copied() else {
            self.rebuild_person_movement(entity, person);
            return None;
        };
        movement.progress_milli = movement.progress_milli.saturating_add(movement.speed_milli);
        if movement.progress_milli < CELL_SCALE as u16 {
            self.movements.insert(entity_key(entity), movement);
            self.transforms
                .insert(entity_key(entity), interpolate_transform(movement));
            return None;
        }
        self.transforms
            .insert(entity_key(entity), Transform::at_cell(movement.to));
        // Callers replace or remove the movement; keep it at the reached cell so
        // that every position query in between sees where the person stands.
        movement.progress_milli = 0;
        movement.from = movement.to;
        self.movements.insert(entity_key(entity), movement);
        Some(movement.from)
    }

    /// Late arrivals keep walking to their shelter while a raid suspends work.
    /// They neither deliver nor collect anything on the way.
    pub(super) fn run_person_retreat_system(&mut self) {
        let mut ids = self.people.keys().map(key_entity).collect::<Vec<_>>();
        ids.sort_unstable();
        for entity in ids {
            let Some(mut person) = self.people.get(entity_key(entity)).copied() else {
                continue;
            };
            if !matches!(
                person.state,
                PersonState::ToTownHall | PersonState::ToShelter
            ) {
                continue;
            }
            let Some(reached) = self.step_person(entity, person) else {
                continue;
            };
            self.advance_retreat(entity, &mut person, reached);
            self.people.insert(entity_key(entity), person);
        }
    }

    /// Enter the refuge once it is reached, otherwise keep walking towards it.
    fn advance_retreat(&mut self, entity: EntityId, person: &mut Person, reached: Cell) {
        let refuge = match person.state {
            PersonState::ToShelter => person.target_entity.unwrap_or(TOWN_ENTITY),
            _ => TOWN_ENTITY,
        };
        let goals = self.storage_goal_cells(refuge, None);
        if !goals.contains(&reached) {
            self.route_person_to_goals(entity, reached, &goals);
        } else if refuge == TOWN_ENTITY && person.cargo == 0 {
            person.state = PersonState::IdleAtTownHall;
            person.target_entity = None;
            self.movements.remove(entity_key(entity));
        } else {
            self.enter_shelter(entity, person, refuge);
        }
    }

    fn enter_shelter(&mut self, entity: EntityId, person: &mut Person, refuge: EntityId) {
        person.state = PersonState::Sheltered;
        person.target_entity = Some(refuge);
        self.movements.remove(entity_key(entity));
        if refuge != TOWN_ENTITY
            && let Some(building) = self.buildings.get(entity_key(refuge))
        {
            let inside = Transform::at_cell(building.cell);
            self.transforms.insert(entity_key(entity), inside);
        }
    }

    /// Nearest reachable refuge: a completed House with a free place, or the
    /// Town Hall, which has room for everyone and wins ties.
    fn nearest_refuge(&self, start: Cell) -> EntityId {
        let mut taken = BTreeMap::<EntityId, u16>::new();
        for (_, person) in self.people.iter() {
            if matches!(
                person.state,
                PersonState::ToShelter | PersonState::Sheltered
            ) && let Some(house) = person.target_entity
            {
                *taken.entry(house).or_default() += 1;
            }
        }
        self.housing
            .iter()
            .filter_map(|(key, housing)| {
                let entity = key_entity(key);
                self.examine_candidate();
                if entity != TOWN_ENTITY
                    && taken.get(&entity).copied().unwrap_or(0) >= housing.capacity
                {
                    return None;
                }
                let goals = self.storage_goal_cells(entity, None);
                Some((self.path_distance_to_any(start, &goals, None)?, entity))
            })
            .min()
            .map_or(TOWN_ENTITY, |(_, entity)| entity)
    }

    /// Put a person without a job on the way to rest: the Town Hall by day, the
    /// nearest refuge once a raid is coming.
    fn retreat_person(&mut self, entity: EntityId, person: &mut Person, start: Cell) {
        let refuge = self.nearest_refuge(start);
        self.work_ticks.remove(entity_key(entity));
        if refuge == TOWN_ENTITY {
            person.state = PersonState::ToTownHall;
            person.target_entity = None;
        } else {
            person.state = PersonState::ToShelter;
            person.target_entity = Some(refuge);
        }
        let goals = self.storage_goal_cells(refuge, None);
        self.route_person_to_goals(entity, start, &goals);
    }

    /// Send everyone who is still out to a refuge, cargo and all, when the raid
    /// itself suspends outdoor work.
    pub(super) fn shelter_people_for_raid(&mut self) {
        let mut ids = self.people.keys().map(key_entity).collect::<Vec<_>>();
        ids.sort_unstable();
        for entity in ids {
            let Some(mut person) = self.people.get(entity_key(entity)).copied() else {
                continue;
            };
            if matches!(
                person.state,
                PersonState::IdleAtTownHall
                    | PersonState::Sheltered
                    | PersonState::ToTownHall
                    | PersonState::ToShelter
            ) {
                continue;
            }
            let start = self.person_cell(entity);
            self.retreat_person(entity, &mut person, start);
            self.people.insert(entity_key(entity), person);
        }
    }

    /// Give a loaded person the next place that can take their cargo.
    fn carry_cargo_onward(&mut self, entity: EntityId, person: &mut Person, start: Cell) -> bool {
        match person.cargo_kind {
            CargoKind::Wood => self.carry_wood_onward(entity, person, start),
            CargoKind::RawWood => {
                let Some(sawmill) = self.nearest_sawmill_with_capacity(start) else {
                    return false;
                };
                person.state = PersonState::ToSawmill;
                person.target_entity = Some(sawmill);
                let goals = self.sawmill_pickup_cells(sawmill, None);
                self.route_person_to_goals(entity, start, &goals);
                true
            }
        }
    }

    /// Settlement storage takes wood first. When all of it is full, the wood goes
    /// straight to an unfinished tower, so a full settlement still builds.
    fn carry_wood_onward(&mut self, entity: EntityId, person: &mut Person, start: Cell) -> bool {
        let (state, target, goals) =
            if let Some(storage) = self.nearest_storage_with_capacity(start, None) {
                let goals = self.storage_goal_cells(storage, None);
                (PersonState::ToStorage, storage, goals)
            } else if let Some(site) = self.open_site_for_carrier(entity, start) {
                let goals = self.construction_goal_cells(site, None);
                (PersonState::ToConstructionSite, site, goals)
            } else {
                return false;
            };
        person.state = state;
        person.target_entity = Some(target);
        self.route_person_to_goals(entity, start, &goals);
        true
    }

    /// First reachable construction site, in placement order, that needs more
    /// wood than other people already carry or fetch for it. No new trip to a
    /// site begins while the settlement rallies.
    fn open_site_for_carrier(&self, carrier: EntityId, start: Cell) -> Option<EntityId> {
        if self.is_rallying() {
            return None;
        }
        self.construction_sites().into_iter().find(|&site| {
            self.examine_candidate();
            let reserved = self
                .people
                .iter()
                .filter(|(key, person)| {
                    key_entity(*key) != carrier && person.target_entity == Some(site)
                })
                .fold(0_u32, |total, (_, person)| {
                    total.saturating_add(construction_reservation(person))
                });
            self.construction_remaining(site) > reserved
                && self
                    .path_distance_to_any(start, &self.construction_goal_cells(site, None), None)
                    .is_some()
        })
    }

    pub(super) fn recall_people_for_raid(&mut self) {
        let mut ids = self.people.keys().map(key_entity).collect::<Vec<_>>();
        ids.sort_unstable();
        for entity in ids {
            let Some(mut person) = self.people.get(entity_key(entity)).copied() else {
                continue;
            };
            let start = self.person_cell(entity);
            let should_finish_delivery = matches!(
                person.state,
                PersonState::ToSawmill | PersonState::ToStorage | PersonState::ToConstructionSite
            ) && person.cargo > 0;
            if matches!(
                person.state,
                PersonState::IdleAtTownHall | PersonState::Sheltered
            ) || should_finish_delivery
            {
                continue;
            }
            self.send_person_home(entity, &mut person, start);
            self.people.insert(entity_key(entity), person);
        }
    }

    pub(super) fn assign_idle_people(&mut self) {
        if self.is_rallying() {
            return;
        }

        let mut reserved_construction = BTreeMap::<EntityId, u32>::new();
        let mut reserved_sawmills = BTreeMap::<EntityId, u32>::new();
        let mut reserved_forests = BTreeMap::<EntityId, u32>::new();
        let mut reserved_loot = BTreeMap::<EntityId, u32>::new();
        for (_, person) in self.people.iter() {
            match person.state {
                PersonState::ToConstructionStorage | PersonState::ToConstructionSite => {
                    if let Some(target) = person.target_entity {
                        let entry = reserved_construction.entry(target).or_default();
                        *entry = entry.saturating_add(construction_reservation(person));
                    }
                }
                PersonState::ToSawmillPickup => {
                    if let Some(target) = person.target_entity {
                        let entry = reserved_sawmills.entry(target).or_default();
                        *entry = entry.saturating_add(u32::from(person.cargo_capacity));
                    }
                }
                PersonState::ToLoot => {
                    if let Some(target) = person.target_entity {
                        let entry = reserved_loot.entry(target).or_default();
                        *entry = entry.saturating_add(u32::from(person.cargo_capacity));
                    }
                }
                PersonState::ToForest | PersonState::HarvestingForest => {
                    if let Some(target) = person.target_entity {
                        let harvest_amount =
                            u32::from(person.cargo_capacity.min(self.rules.economy.sawmill_output));
                        let entry = reserved_forests.entry(target).or_default();
                        *entry = entry.saturating_add(harvest_amount);
                    }
                }
                _ => {}
            }
        }

        // The index is built lazily, at most once per tick, the first time an
        // idle worker needs a decision. Assignment itself never changes stored
        // wood, towers or buildings, so the start-independent facts it holds
        // stay valid for the whole loop; reservations prune it as they grow.
        let mut index: Option<LogisticsIndex> = None;
        let mut ids = self.people.keys().map(key_entity).collect::<Vec<_>>();
        ids.sort_unstable();
        for entity in ids {
            let Some(mut person) = self.people.get(entity_key(entity)).copied() else {
                continue;
            };
            if !matches!(
                person.state,
                PersonState::IdleAtTownHall | PersonState::Sheltered
            ) {
                continue;
            }
            let start = self.person_cell(entity);
            if person.cargo > 0 {
                // The raid interrupted this delivery. Take it up again, or wait
                // at the Town Hall until something can take the cargo.
                if !self.carry_cargo_onward(entity, &mut person, start) {
                    self.send_person_home(entity, &mut person, start);
                }
                if person.state == PersonState::ToConstructionSite
                    && let Some(site) = person.target_entity
                {
                    let entry = reserved_construction.entry(site).or_default();
                    *entry = entry.saturating_add(construction_reservation(&person));
                    if let Some(index) = index.as_mut() {
                        index.prune(LogisticsPool::Sites, site, *entry);
                    }
                }
                self.people.insert(entity_key(entity), person);
                continue;
            }
            let index = index.get_or_insert_with(|| {
                self.logistics_index(
                    &reserved_construction,
                    &reserved_sawmills,
                    &reserved_forests,
                    &reserved_loot,
                )
            });

            if let Some(site) = index.open_sites.keys().next().copied()
                && self.examine_candidate()
                && self
                    .nearest_storage_with_wood_for_site_among(site, start, &index.stocked_storage)
                    .is_some()
            {
                person.state = PersonState::ToConstructionStorage;
                person.target_entity = Some(site);
                self.people.insert(entity_key(entity), person);
                self.rebuild_person_movement(entity, person);
                let entry = reserved_construction.entry(site).or_default();
                *entry = entry.saturating_add(u32::from(person.cargo_capacity));
                index.prune(LogisticsPool::Sites, site, *entry);
                continue;
            }

            if let Some(drop) = self.nearest_loot(index, start) {
                person.state = PersonState::ToLoot;
                person.target_entity = Some(drop);
                self.people.insert(entity_key(entity), person);
                let goals = self.loot_goal_cells(drop, None);
                self.route_person_to_goals(entity, start, &goals);
                let entry = reserved_loot.entry(drop).or_default();
                *entry = entry.saturating_add(u32::from(person.cargo_capacity));
                index.prune(LogisticsPool::Loot, drop, *entry);
                continue;
            }

            if let Some(target) = self.best_sawmill_for_person(index, &reserved_sawmills) {
                let goals = self.sawmill_pickup_cells(target, None);
                if let Some(next) = self.next_path_step_to_any(start, &goals, None) {
                    person.state = PersonState::ToSawmillPickup;
                    person.target_entity = Some(target);
                    self.people.insert(entity_key(entity), person);
                    self.movements.insert(
                        entity_key(entity),
                        Movement {
                            from: start,
                            to: next,
                            progress_milli: 0,
                            speed_milli: self.rules.population.speed_milli,
                        },
                    );
                    let entry = reserved_sawmills.entry(target).or_default();
                    *entry = entry.saturating_add(u32::from(person.cargo_capacity));
                    index.prune(LogisticsPool::SawmillPickups, target, *entry);
                    continue;
                }
            }

            let harvest_amount =
                u32::from(person.cargo_capacity.min(self.rules.economy.sawmill_output));
            let Some(forest) =
                self.best_forest_for_person(index, start, harvest_amount, &reserved_forests)
            else {
                continue;
            };
            let goals = self.forest_goal_cells(forest, None);
            let Some(next) = self.next_path_step_to_any(start, &goals, None) else {
                continue;
            };
            person.state = PersonState::ToForest;
            person.target_entity = Some(forest);
            self.people.insert(entity_key(entity), person);
            self.movements.insert(
                entity_key(entity),
                Movement {
                    from: start,
                    to: next,
                    progress_milli: 0,
                    speed_milli: self.rules.population.speed_milli,
                },
            );
            let entry = reserved_forests.entry(forest).or_default();
            *entry = entry.saturating_add(harvest_amount);
            index.prune(LogisticsPool::Forests, forest, *entry);
        }
    }

    /// Count one logistics candidate examination. Returns `true` so it can be
    /// chained into a condition.
    fn examine_candidate(&self) -> bool {
        self.count_work(|work| work.logistics_candidate_searches += 1);
        true
    }

    /// One sweep over every relevant logistics candidate (construction sites,
    /// sawmills, settlement storage and forests), keeping only those that can
    /// still serve an idle worker given the current reservations. Each
    /// candidate is examined once, so the sweep costs `C` searches per tick
    /// regardless of how many workers are idle.
    fn logistics_index(
        &self,
        reserved_construction: &BTreeMap<EntityId, u32>,
        reserved_sawmills: &BTreeMap<EntityId, u32>,
        reserved_forests: &BTreeMap<EntityId, u32>,
        reserved_loot: &BTreeMap<EntityId, u32>,
    ) -> LogisticsIndex {
        let mut index = LogisticsIndex::default();
        for site in self.construction_sites() {
            self.examine_candidate();
            let remaining = self.construction_remaining(site);
            let reserved = reserved_construction.get(&site).copied().unwrap_or(0);
            if remaining > reserved {
                index.open_sites.insert(site, remaining);
            }
        }
        for entity in self.settlement_storage_ids() {
            self.examine_candidate();
            if self
                .storage
                .get(entity_key(entity))
                .is_some_and(|storage| storage.wood > 0)
            {
                index.stocked_storage.push(entity);
            }
            if self
                .storage
                .get(entity_key(entity))
                .is_some_and(|storage| storage.wood < storage.wood_capacity)
            {
                index.storage_has_room = true;
            }
        }
        // Loot waits where it lies until some storage can take it.
        if index.storage_has_room {
            for key in self.loot.keys() {
                self.examine_candidate();
                let entity = key_entity(key);
                let amount = self.storage.get(key).map_or(0, |storage| storage.wood);
                if amount > reserved_loot.get(&entity).copied().unwrap_or(0) {
                    index.loot.insert(entity, amount);
                }
            }
        }
        let mut sawmills = self.producers.keys().map(key_entity).collect::<Vec<_>>();
        sawmills.sort_unstable();
        for entity in sawmills {
            self.examine_candidate();
            let Some(storage) = self.storage.get(entity_key(entity)) else {
                continue;
            };
            if storage.wood < storage.wood_capacity {
                index.sawmills_with_capacity.push(entity);
            }
            let reserved = reserved_sawmills.get(&entity).copied().unwrap_or(0);
            if storage.wood > reserved {
                index.sawmill_pickups.insert(entity, storage.wood);
            }
        }
        for (key, building) in self.buildings.iter() {
            if building.kind != BuildingKind::Forest {
                continue;
            }
            self.examine_candidate();
            let entity = key_entity(key);
            let Some(storage) = self.storage.get(key) else {
                continue;
            };
            let reserved = reserved_forests.get(&entity).copied().unwrap_or(0);
            if storage.wood > reserved {
                index.forests.insert(entity, storage.wood);
            }
        }
        index
    }

    /// Nearest reachable dropped loot that is not fully claimed, ties by the
    /// lowest entity id.
    fn nearest_loot(&self, index: &LogisticsIndex, start: Cell) -> Option<EntityId> {
        index
            .loot
            .keys()
            .filter_map(|&entity| {
                self.examine_candidate();
                let goals = self.loot_goal_cells(entity, None);
                Some((self.path_distance_to_any(start, &goals, None)?, entity))
            })
            .min()
            .map(|(_, entity)| entity)
    }

    fn best_sawmill_for_person(
        &self,
        index: &LogisticsIndex,
        reserved: &BTreeMap<EntityId, u32>,
    ) -> Option<EntityId> {
        // Highest unreserved stock first, ties by the lowest entity id.
        index
            .sawmill_pickups
            .iter()
            .map(|(entity, stored)| {
                self.examine_candidate();
                let available = stored.saturating_sub(reserved.get(entity).copied().unwrap_or(0));
                (std::cmp::Reverse(available), *entity)
            })
            .min()
            .map(|(_, entity)| entity)
    }

    fn best_forest_for_person(
        &self,
        index: &LogisticsIndex,
        start: Cell,
        harvest_amount: u32,
        reserved: &BTreeMap<EntityId, u32>,
    ) -> Option<EntityId> {
        if index.forests.is_empty() || index.sawmills_with_capacity.is_empty() {
            return None;
        }
        self.nearest_sawmill_among(start, true, &index.sawmills_with_capacity)?;
        index
            .forests
            .keys()
            .filter_map(|entity| {
                self.examine_candidate();
                let reserved_wood = reserved.get(entity).copied().unwrap_or(0);
                let goals = self.forest_goal_cells(*entity, None);
                let distance = self.path_distance_to_any(start, &goals, None)?;
                let reserved_batches = reserved_wood.checked_div(harvest_amount).unwrap_or(0);
                Some((reserved_batches, reserved_wood, distance, *entity))
            })
            .min()
            .map(|(_, _, _, entity)| entity)
    }

    fn nearest_sawmill_with_capacity(&self, start: Cell) -> Option<EntityId> {
        self.nearest_sawmill_matching(start, true)
    }

    fn nearest_sawmill(&self, start: Cell) -> Option<EntityId> {
        self.nearest_sawmill_matching(start, false)
    }

    fn nearest_sawmill_matching(&self, start: Cell, require_capacity: bool) -> Option<EntityId> {
        let sawmills = self.producers.keys().map(key_entity).collect::<Vec<_>>();
        self.nearest_sawmill_among(start, require_capacity, &sawmills)
    }

    /// Nearest reachable sawmill among `sawmills` (optionally only those with
    /// free local capacity), ties by the lowest entity id.
    fn nearest_sawmill_among(
        &self,
        start: Cell,
        require_capacity: bool,
        sawmills: &[EntityId],
    ) -> Option<EntityId> {
        let mut candidates = sawmills
            .iter()
            .copied()
            .filter_map(|entity| {
                self.count_work(|work| work.logistics_candidate_searches += 1);
                let storage = self.storage.get(entity_key(entity))?;
                if require_capacity && storage.wood >= storage.wood_capacity {
                    return None;
                }
                let goals = self.sawmill_pickup_cells(entity, None);
                let distance = self.path_distance_to_any(start, &goals, None)?;
                Some((distance, entity))
            })
            .collect::<Vec<_>>();
        candidates.sort_unstable();
        candidates.first().map(|(_, entity)| *entity)
    }

    fn forest_goal_cells(&self, entity: EntityId, extra_block: Option<Cell>) -> Vec<Cell> {
        let Some(building) = self.buildings.get(entity_key(entity)) else {
            return Vec::new();
        };
        if building.kind != BuildingKind::Forest {
            return Vec::new();
        }
        self.adjacent_walkable_cells(building.cell, extra_block)
    }

    fn person_cell(&self, entity: EntityId) -> Cell {
        self.movements.get(entity_key(entity)).map_or_else(
            || {
                self.transforms
                    .get(entity_key(entity))
                    .copied()
                    .map_or(town_center(), cell_for_transform)
            },
            |movement| movement.from,
        )
    }

    pub(super) fn take_sawmill_wood(&mut self, sawmill: EntityId, capacity: u16) -> u16 {
        let Some(storage) = self.storage.get_mut(entity_key(sawmill)) else {
            return 0;
        };
        let amount = storage.wood.min(u32::from(capacity));
        storage.wood -= amount;
        u16::try_from(amount).unwrap_or(u16::MAX)
    }

    pub(super) fn send_person_home(&mut self, entity: EntityId, person: &mut Person, start: Cell) {
        if self.is_rallying() {
            self.retreat_person(entity, person, start);
            return;
        }
        person.state = PersonState::ToTownHall;
        person.target_entity = None;
        self.work_ticks.remove(entity_key(entity));
        self.route_person_to_goals(entity, start, &town_goal_cells());
    }

    pub(super) fn route_person_to_goals(&mut self, entity: EntityId, start: Cell, goals: &[Cell]) {
        if let Some(next) = self.next_path_step_to_any(start, goals, None) {
            self.movements.insert(
                entity_key(entity),
                Movement {
                    from: start,
                    to: next,
                    progress_milli: 0,
                    speed_milli: self.rules.population.speed_milli,
                },
            );
        } else {
            self.movements.remove(entity_key(entity));
        }
    }

    pub(super) fn rebuild_person_movement(&mut self, entity: EntityId, person: Person) {
        let start = self.person_cell(entity);
        let goals = match person.state {
            PersonState::IdleAtTownHall
            | PersonState::Sheltered
            | PersonState::HarvestingForest => return,
            PersonState::ToTownHall => town_goal_cells(),
            PersonState::ToShelter => person
                .target_entity
                .map_or_else(Vec::new, |house| self.storage_goal_cells(house, None)),
            PersonState::ToForest => person
                .target_entity
                .map_or_else(Vec::new, |target| self.forest_goal_cells(target, None)),
            PersonState::ToSawmill | PersonState::ToSawmillPickup => person
                .target_entity
                .map_or_else(Vec::new, |target| self.sawmill_pickup_cells(target, None)),
            PersonState::ToLoot => person
                .target_entity
                .map_or_else(Vec::new, |drop| self.loot_goal_cells(drop, None)),
            PersonState::ToStorage => person
                .target_entity
                .map_or_else(Vec::new, |target| self.storage_goal_cells(target, None)),
            PersonState::ToConstructionStorage => {
                person.target_entity.map_or_else(Vec::new, |site| {
                    self.nearest_storage_with_wood_for_site(site, start)
                        .map_or_else(Vec::new, |storage| self.storage_goal_cells(storage, None))
                })
            }
            PersonState::ToConstructionSite => person
                .target_entity
                .map_or_else(Vec::new, |site| self.construction_goal_cells(site, None)),
        };
        self.route_person_to_goals(entity, start, &goals);
    }

    pub(super) fn construction_goal_cells(
        &self,
        site: EntityId,
        extra_block: Option<Cell>,
    ) -> Vec<Cell> {
        let Some(building) = self.buildings.get(entity_key(site)) else {
            return Vec::new();
        };
        self.adjacent_walkable_cells(building.cell, extra_block)
    }
}

/// Wood a person on a construction job is expected to bring to the site.
fn construction_reservation(person: &Person) -> u32 {
    match person.state {
        PersonState::ToConstructionStorage => u32::from(person.cargo_capacity),
        PersonState::ToConstructionSite => u32::from(person.cargo),
        _ => 0,
    }
}

/// Start-independent logistics candidates for one tick's idle-worker
/// assignment pass. Every entry can still serve a worker under the current
/// reservations; entries are pruned as soon as reservations exhaust them, so
/// an idle worker with nothing assignable examines no candidates at all.
#[derive(Default)]
struct LogisticsIndex {
    /// Construction site -> remaining build requirement, for sites whose
    /// requirement exceeds the wood already reserved for them.
    open_sites: BTreeMap<EntityId, u32>,
    /// Settlement storage nodes holding wood, in ascending entity order.
    stocked_storage: Vec<EntityId>,
    /// Sawmills with free local capacity, in ascending entity order.
    sawmills_with_capacity: Vec<EntityId>,
    /// Sawmill -> stored wood, for sawmills with unreserved stock.
    sawmill_pickups: BTreeMap<EntityId, u32>,
    /// Whether any settlement storage can take more wood.
    storage_has_room: bool,
    /// Dropped loot -> wood, for drops with unreserved wood.
    loot: BTreeMap<EntityId, u32>,
    /// Forest -> stock, for forests with unreserved stock.
    forests: BTreeMap<EntityId, u32>,
}

#[derive(Clone, Copy)]
enum LogisticsPool {
    Sites,
    SawmillPickups,
    Loot,
    Forests,
}

impl LogisticsIndex {
    /// Drop `entity` from `pool` once `reserved` covers its whole amount.
    fn prune(&mut self, pool: LogisticsPool, entity: EntityId, reserved: u32) {
        let entries = match pool {
            LogisticsPool::Sites => &mut self.open_sites,
            LogisticsPool::SawmillPickups => &mut self.sawmill_pickups,
            LogisticsPool::Loot => &mut self.loot,
            LogisticsPool::Forests => &mut self.forests,
        };
        if entries
            .get(&entity)
            .is_some_and(|amount| *amount <= reserved)
        {
            entries.remove(&entity);
        }
    }
}
