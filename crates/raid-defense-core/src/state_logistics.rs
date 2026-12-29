use super::*;

/// Speed of a movement whose person has just reached the next cell and has not
/// been given a new step yet.
const ARRIVED: u16 = 0;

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
            if person.state == PersonState::AtPost
                && let Some(Duty::Explore(region)) = person.duty
            {
                self.work_on_survey(entity, region, report);
                continue;
            }
            if matches!(
                person.state,
                PersonState::IdleAtTownHall | PersonState::Sheltered | PersonState::AtPost
            ) {
                continue;
            }

            if person.state == PersonState::Repairing {
                self.work_on_repair(entity, &mut person, report);
                self.people.insert(entity_key(entity), person);
                continue;
            }

            if person.state == PersonState::Crafting {
                self.work_on_batch(entity, &mut person, report);
                self.people.insert(entity_key(entity), person);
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
                if let Some(at) = self.transforms.get(entity_key(forest)).copied() {
                    report.cues.push(TickCue::Harvest { at });
                }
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
                PersonState::IdleAtTownHall | PersonState::Sheltered | PersonState::AtPost => {}
                PersonState::ToPost => self.advance_to_post(entity, &mut person, reached),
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
                PersonState::HarvestingForest | PersonState::Repairing | PersonState::Crafting => {
                    unreachable!("work in place is handled before movement")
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
                PersonState::ToConstructionStorage
                | PersonState::ToRepairStorage
                | PersonState::ToSupplyStorage => {
                    let purpose = person.state;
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
                        let remaining = match purpose {
                            PersonState::ToRepairStorage => self.repair_wood_needed(site),
                            PersonState::ToSupplyStorage => self.workshop_wood_needed(site),
                            _ => self.construction_remaining(site),
                        };
                        let pickup_limit = u32::from(person.cargo_capacity).min(remaining);
                        let pickup = self.take_wood_at(source, pickup_limit);
                        let pickup_u16 = u16::try_from(pickup).unwrap_or(u16::MAX);
                        person.cargo = pickup_u16;
                        person.cargo_kind = CargoKind::Wood;
                        report.wood_picked_up = report.wood_picked_up.saturating_add(pickup_u16);
                        if pickup_u16 == 0 {
                            self.send_person_home(entity, &mut person, reached);
                        } else {
                            person.state = match purpose {
                                PersonState::ToRepairStorage => PersonState::ToRepairSite,
                                PersonState::ToSupplyStorage => PersonState::ToSupplySite,
                                _ => PersonState::ToConstructionSite,
                            };
                            person.target_entity = Some(site);
                            let goals = self.storage_goal_cells(site, None);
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
                        self.complete_construction_if_ready(site, report);
                        self.send_person_home(entity, &mut person, reached);
                    } else {
                        self.route_person_to_goals(entity, reached, &goals);
                    }
                }
                PersonState::ToSupplySite => {
                    let workshop = person.target_entity.unwrap_or(TOWN_ENTITY);
                    let goals = self.storage_goal_cells(workshop, None);
                    if goals.contains(&reached) {
                        let stored = self.store_wood_at(workshop, u32::from(person.cargo));
                        person.cargo -= saturating_u16(stored);
                        if person.cargo == 0
                            || !self.carry_wood_onward(entity, &mut person, reached)
                        {
                            self.send_person_home(entity, &mut person, reached);
                        }
                    } else {
                        self.route_person_to_goals(entity, reached, &goals);
                    }
                }
                PersonState::ToWorkshop => {
                    let workshop = person.target_entity.unwrap_or(TOWN_ENTITY);
                    let goals = self.storage_goal_cells(workshop, None);
                    if goals.contains(&reached) {
                        person.state = PersonState::Crafting;
                        self.movements.remove(entity_key(entity));
                        self.work_ticks.insert(
                            entity_key(entity),
                            self.rules.buildings.workshop.ticks_per_batch,
                        );
                    } else {
                        self.route_person_to_goals(entity, reached, &goals);
                    }
                }
                PersonState::ToAmmunitionPickup | PersonState::ToAmmunitionDelivery => {
                    self.advance_ammunition_run(entity, &mut person, reached, report);
                }
                PersonState::ToRepairSite => {
                    let building = person.target_entity.unwrap_or(TOWN_ENTITY);
                    let goals = self.storage_goal_cells(building, None);
                    if goals.contains(&reached) {
                        person.state = PersonState::Repairing;
                        self.movements.remove(entity_key(entity));
                        self.work_ticks
                            .insert(entity_key(entity), self.rules.repairs.ticks_per_wood);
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
        // The place of a duty is gone, and the duty with it.
        person.duty = None;
        self.people.insert(entity_key(entity), person);
        self.drop_job(entity);
        true
    }

    /// Take someone off what they are doing. They keep their cargo and bring it
    /// to the next place that takes it, or go home.
    pub(super) fn drop_job(&mut self, entity: EntityId) {
        let Some(mut person) = self.people.get(entity_key(entity)).copied() else {
            return;
        };
        let start = self.person_cell(entity);
        person.target_entity = None;
        self.work_ticks.remove(entity_key(entity));
        if self.is_night() && self.rules.cycle.pause_economy_during_raids {
            self.retreat_person(entity, &mut person, start);
        } else if person.cargo == 0 || !self.carry_cargo_onward(entity, &mut person, start) {
            self.send_person_home(entity, &mut person, start);
        }
        self.people.insert(entity_key(entity), person);
    }

    /// Move a person along their route. Returns the cell they just reached, or
    /// `None` while they are between cells or have no route yet.
    fn step_person(&mut self, entity: EntityId, person: Person) -> Option<Cell> {
        let on_the_way = |movement: &Movement| movement.speed_milli != ARRIVED;
        let Some(mut movement) = self
            .movements
            .get(entity_key(entity))
            .copied()
            .filter(on_the_way)
        else {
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
        // that every position query in between sees where the person stands. What
        // is left of this tick's walk counts towards the next cell.
        movement.progress_milli -= CELL_SCALE as u16;
        movement.from = movement.to;
        movement.speed_milli = ARRIVED;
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
                PersonState::ToTownHall | PersonState::ToShelter | PersonState::ToPost
            ) {
                continue;
            }
            let Some(reached) = self.step_person(entity, person) else {
                continue;
            };
            if person.state == PersonState::ToPost {
                self.advance_to_post(entity, &mut person, reached);
            } else {
                self.advance_retreat(entity, &mut person, reached);
            }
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
                if !self.is_active(entity) {
                    return None;
                }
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
            ) || Self::holds_post(&person)
            {
                continue;
            }
            let start = self.person_cell(entity);
            self.retreat_person(entity, &mut person, start);
            self.people.insert(entity_key(entity), person);
        }
    }

    /// Give a loaded person the next place that can take their cargo.
    pub(super) fn carry_cargo_onward(
        &mut self,
        entity: EntityId,
        person: &mut Person,
        start: Cell,
    ) -> bool {
        match person.cargo_kind {
            CargoKind::Wood => self.carry_wood_onward(entity, person, start),
            CargoKind::Ammunition => self.carry_ammunition_onward(entity, person, start),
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
    pub(super) fn carry_wood_onward(
        &mut self,
        entity: EntityId,
        person: &mut Person,
        start: Cell,
    ) -> bool {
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
                .filter(|(key, _)| key_entity(*key) != carrier)
                .filter_map(|(_, person)| self.job_claim(person))
                .filter(|(kind, target, _)| *kind == JobKind::Build && *target == site)
                .fold(0_u32, |total, (_, _, wood)| total.saturating_add(wood));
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
                PersonState::ToSawmill
                    | PersonState::ToStorage
                    | PersonState::ToConstructionSite
                    | PersonState::ToSupplySite
                    | PersonState::ToAmmunitionDelivery
            ) && person.cargo > 0;
            if matches!(
                person.state,
                PersonState::IdleAtTownHall | PersonState::Sheltered
            ) || Self::holds_post(&person)
                || should_finish_delivery
            {
                continue;
            }
            self.send_person_home(entity, &mut person, start);
            self.people.insert(entity_key(entity), person);
        }
    }

    fn nearest_sawmill_with_capacity(&self, start: Cell) -> Option<EntityId> {
        self.nearest_sawmill_matching(start, true)
    }

    fn nearest_sawmill(&self, start: Cell) -> Option<EntityId> {
        self.nearest_sawmill_matching(start, false)
    }

    fn nearest_sawmill_matching(&self, start: Cell, require_capacity: bool) -> Option<EntityId> {
        let sawmills = self
            .producers
            .keys()
            .map(key_entity)
            .filter(|sawmill| self.is_active(*sawmill))
            .collect::<Vec<_>>();
        self.nearest_sawmill_among(start, require_capacity, &sawmills)
    }

    /// Nearest reachable sawmill among `sawmills` (optionally only those with
    /// free local capacity), ties by the lowest entity id.
    pub(super) fn nearest_sawmill_among(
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

    pub(super) fn forest_goal_cells(
        &self,
        entity: EntityId,
        extra_block: Option<Cell>,
    ) -> Vec<Cell> {
        let Some(building) = self.buildings.get(entity_key(entity)) else {
            return Vec::new();
        };
        if building.kind != BuildingKind::Forest {
            return Vec::new();
        }
        self.adjacent_walkable_cells(building.cell, extra_block)
    }

    pub(super) fn person_cell(&self, entity: EntityId) -> Cell {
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
            let speed_milli = self.speed_into(next, self.rules.population.speed_milli);
            let progress_milli = self
                .movements
                .get(entity_key(entity))
                .filter(|movement| movement.speed_milli == ARRIVED && movement.from == start)
                .map_or(0, |movement| movement.progress_milli);
            self.movements.insert(
                entity_key(entity),
                Movement {
                    from: start,
                    to: next,
                    progress_milli,
                    speed_milli,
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
            | PersonState::AtPost
            | PersonState::HarvestingForest
            | PersonState::Repairing
            | PersonState::Crafting => return,
            PersonState::ToPost => self.post_goal_cells(&person, None),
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
            PersonState::ToConstructionStorage
            | PersonState::ToRepairStorage
            | PersonState::ToSupplyStorage => person.target_entity.map_or_else(Vec::new, |site| {
                self.nearest_storage_with_wood_for_site(site, start)
                    .map_or_else(Vec::new, |storage| self.storage_goal_cells(storage, None))
            }),
            PersonState::ToAmmunitionPickup => self
                .nearest_stocked_workshop(start)
                .map_or_else(Vec::new, |workshop| self.storage_goal_cells(workshop, None)),
            PersonState::ToConstructionSite
            | PersonState::ToRepairSite
            | PersonState::ToSupplySite
            | PersonState::ToWorkshop
            | PersonState::ToAmmunitionDelivery => person
                .target_entity
                .map_or_else(Vec::new, |site| self.storage_goal_cells(site, None)),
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
