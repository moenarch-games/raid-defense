use super::*;

impl GameState {
    /// Create a building entity on `cell`, taking up a road that lies there.
    pub(super) fn found_building(
        &mut self,
        kind: BuildingKind,
        cell: Cell,
        max_health: Option<u16>,
    ) -> EntityId {
        let road = self.buildings.iter().find_map(|(key, building)| {
            (building.cell == cell && building.kind == BuildingKind::Road).then_some(key)
        });
        if let Some(key) = road {
            self.buildings.remove(key);
            self.transforms.remove(key);
            self.alive.remove(key);
        }
        let entity = self.allocate_entity();
        let key = entity_key(entity);
        self.transforms.insert(key, Transform::at_cell(cell));
        if let Some(maximum) = max_health {
            self.health.insert(
                key,
                Health {
                    current: maximum,
                    maximum,
                },
            );
        }
        self.buildings.insert(key, Building { kind, cell });
        self.invalidate_navigation();
        entity
    }

    /// Turn a fresh building into a site that waits for `wood_required`.
    pub(super) fn start_construction(&mut self, entity: EntityId, wood_required: u32) {
        self.under_construction.insert(entity_key(entity), ());
        self.storage.insert(
            entity_key(entity),
            ResourceStorage {
                wood: 0,
                wood_capacity: wood_required,
            },
        );
    }

    pub(super) fn place_tower(
        &mut self,
        cell: Cell,
        archetype: TowerArchetype,
    ) -> Result<Event, GameError> {
        let cost = self.check_place_tower(cell, archetype)?;

        let entity = self.found_building(
            BuildingKind::Tower,
            cell,
            Some(self.rules.towers.max_health),
        );
        self.towers.insert(
            entity_key(entity),
            Tower {
                archetype,
                level: 0,
            },
        );
        self.start_construction(entity, cost);

        Ok(Event::TowerConstructionStarted {
            entity,
            cell,
            archetype,
            wood_required: cost,
        })
    }

    pub(super) fn place_sawmill(&mut self, cell: Cell) -> Result<Event, GameError> {
        let cost = self.check_place_sawmill(cell)?;
        let building_rules = self.rules.buildings.sawmill;

        let entity =
            self.found_building(BuildingKind::Sawmill, cell, Some(building_rules.max_health));
        // This component is the sawmill's forestry work profile. It no longer
        // advances autonomously: people perform the actual forest harvest.
        self.producers.insert(
            entity_key(entity),
            ResourceProducer {
                resource: ResourceKind::Wood,
                amount: self.rules.economy.sawmill_output,
                interval_ticks: self.rules.economy.sawmill_interval_ticks,
                progress_ticks: 0,
            },
        );
        self.storage.insert(
            entity_key(entity),
            ResourceStorage {
                wood: 0,
                wood_capacity: self.rules.economy.sawmill_local_wood_capacity,
            },
        );
        self.spend_wood(cost);

        Ok(Event::SawmillBuilt {
            entity,
            cell,
            wood_cost: cost,
        })
    }

    pub(super) fn place_storage_house(&mut self, cell: Cell) -> Result<Event, GameError> {
        let cost = self.check_place_storage_house(cell)?;
        let building_rules = self.rules.buildings.storage_house;

        let entity = self.found_building(
            BuildingKind::StorageHouse,
            cell,
            Some(building_rules.max_health),
        );
        self.storage.insert(
            entity_key(entity),
            ResourceStorage {
                wood: 0,
                wood_capacity: self.rules.economy.storage_house_wood_capacity,
            },
        );
        self.spend_wood(cost);

        Ok(Event::StorageHouseBuilt {
            entity,
            cell,
            wood_cost: cost,
            wood_capacity: self.rules.economy.storage_house_wood_capacity,
        })
    }

    pub(super) fn place_house(&mut self, cell: Cell) -> Result<Event, GameError> {
        let cost = self.check_place_house(cell)?;
        let house_rules = self.rules.buildings.house;

        let entity = self.found_building(BuildingKind::House, cell, Some(house_rules.max_health));
        self.housing.insert(
            entity_key(entity),
            Housing {
                capacity: house_rules.population_capacity,
            },
        );
        self.spend_wood(cost);
        for _ in 0..house_rules.people_added {
            self.spawn_person();
        }

        Ok(Event::HouseBuilt {
            entity,
            cell,
            wood_cost: cost,
            people_added: house_rules.people_added,
            population_capacity: self.population_capacity(),
        })
    }

    pub(super) fn upgrade_tower(&mut self, cell: Cell) -> Result<Event, GameError> {
        let (entity, tower, cost) = self.check_upgrade_tower(cell)?;

        let next_level = tower.level + 1;
        let cooldown_remaining = self
            .attacks
            .get(entity_key(entity))
            .map_or(0, |attack| attack.cooldown_remaining);
        let next_attack = attack_for(self.rules, tower.archetype, next_level, cooldown_remaining);
        self.towers.insert(
            entity_key(entity),
            Tower {
                archetype: tower.archetype,
                level: next_level,
            },
        );
        self.attacks.insert(entity_key(entity), next_attack);
        self.spend_wood(cost);

        Ok(Event::TowerUpgraded {
            entity,
            archetype: tower.archetype,
            level: next_level,
            wood_cost: cost,
        })
    }

    /// Validate a player command exactly as [`GameState::apply`] would, without
    /// mutating authoritative state or cloning the world.
    ///
    /// Placement checks reuse retained navigation for the hypothetical topology,
    /// so validation work is bounded by the grid and the number of navigation
    /// goals rather than by the number of raiders or workers.
    pub fn validate_command(&self, command: Command) -> Result<(), GameError> {
        match command {
            Command::PlaceTower { x, z, archetype } => self
                .check_place_tower(Cell::new(x, z), archetype)
                .map(|_| ()),
            Command::PlaceSawmill { x, z } => self.check_place_sawmill(Cell::new(x, z)).map(|_| ()),
            Command::PlaceStorageHouse { x, z } => {
                self.check_place_storage_house(Cell::new(x, z)).map(|_| ())
            }
            Command::PlaceHouse { x, z } => self.check_place_house(Cell::new(x, z)).map(|_| ()),
            Command::PlaceRoad { x, z } => self.check_place_road(Cell::new(x, z)).map(|_| ()),
            Command::PlaceGate { x, z } => self.check_place_gate(Cell::new(x, z)).map(|_| ()),
            Command::PlaceWorkshop { x, z } => {
                self.check_place_workshop(Cell::new(x, z)).map(|_| ())
            }
            Command::SetGate { x, z, open } => {
                self.check_set_gate(Cell::new(x, z), open).map(|_| ())
            }
            Command::UpgradeTower { x, z } => self.check_upgrade_tower(Cell::new(x, z)).map(|_| ()),
            Command::ContinueEndless => self.check_continue_endless(),
            Command::ExploreRegion { region } => self.check_explore_region(region).map(|_| ()),
            Command::PlaceOutpost { x, z } => self.check_place_outpost(Cell::new(x, z)).map(|_| ()),
            Command::SetTowerCrew { x, z, crew } => {
                self.check_set_tower_crew(Cell::new(x, z), crew).map(|_| ())
            }
            Command::SetRepairPriority { x, z, .. } => {
                self.check_set_repair_priority(Cell::new(x, z)).map(|_| ())
            }
            Command::StartWave => self.check_start_wave().map(|_| ()),
            Command::AdvanceTick => Ok(()),
        }
    }

    /// Whether the scenario offers a building at all.
    pub(super) fn require_buildable(&self, buildable: Buildable) -> Result<(), GameError> {
        if self.rules.roster.allows(buildable) {
            Ok(())
        } else {
            Err(GameError::NotInScenario)
        }
    }

    fn check_place_tower(&self, cell: Cell, archetype: TowerArchetype) -> Result<u32, GameError> {
        self.require_buildable(Buildable::tower(archetype))?;
        if self.completed_waves < self.rules.tower(archetype).unlock_completed_waves {
            return Err(GameError::TowerLocked);
        }
        self.validate_build_cell(cell)?;
        let cost = self.rules.tower(archetype).build_cost;
        self.require_wood(cost)?;
        self.validate_blocking_build(cell, None)?;
        if !self.site_reachable_from_town(cell, cell) {
            return Err(GameError::PathBlocked);
        }
        Ok(cost)
    }

    fn check_place_sawmill(&self, cell: Cell) -> Result<u32, GameError> {
        self.require_buildable(Buildable::Sawmill)?;
        self.validate_build_cell(cell)?;
        let cost = self.rules.buildings.sawmill.wood_cost;
        self.require_wood(cost)?;
        self.validate_blocking_build(cell, Some(cell))?;
        Ok(cost)
    }

    fn check_place_storage_house(&self, cell: Cell) -> Result<u32, GameError> {
        self.require_buildable(Buildable::StorageHouse)?;
        self.validate_build_cell(cell)?;
        let cost = self.rules.buildings.storage_house.wood_cost;
        self.require_wood(cost)?;
        self.validate_blocking_build(cell, None)?;
        Ok(cost)
    }

    fn check_place_house(&self, cell: Cell) -> Result<u32, GameError> {
        self.require_buildable(Buildable::House)?;
        if !self.houses_unlocked() {
            return Err(GameError::HouseLocked);
        }
        self.validate_build_cell(cell)?;
        let cost = self.rules.buildings.house.wood_cost;
        self.require_wood(cost)?;
        self.validate_blocking_build(cell, None)?;
        Ok(cost)
    }

    fn check_upgrade_tower(&self, cell: Cell) -> Result<(EntityId, Tower, u32), GameError> {
        if self.town_health() == 0 {
            return Err(GameError::GameOver);
        }
        if !self.cell_exists(cell) {
            return Err(GameError::OutOfBounds);
        }
        self.require_secured(cell)?;
        let entity = self.tower_entity_at(cell).ok_or(GameError::NoTower)?;
        let tower = self
            .towers
            .get(entity_key(entity))
            .copied()
            .expect("tower buildings always have a tower component");
        let cost = self
            .rules
            .tower_upgrade_cost(tower.archetype, tower.level)
            .ok_or(GameError::MaxTowerLevel)?;
        self.require_wood(cost)?;
        Ok((entity, tower, cost))
    }

    fn check_start_wave(&self) -> Result<(u32, u16), GameError> {
        if self.town_health() == 0 {
            return Err(GameError::GameOver);
        }
        if self.is_night() || self.is_rallying() {
            return Err(GameError::RaidersStillActive);
        }
        let next_wave = self.wave.saturating_add(1);
        let (_, raiders) = self.wave_definition(next_wave)?;
        Ok((next_wave, raiders))
    }

    /// Whether something may be put on `cell` at all.
    pub(super) fn validate_open_cell(&self, cell: Cell) -> Result<(), GameError> {
        if self.town_health() == 0 {
            return Err(GameError::GameOver);
        }
        if !self.cell_exists(cell) {
            return Err(GameError::OutOfBounds);
        }
        if is_town_cell(cell) || self.is_entrance_cell(cell) {
            return Err(GameError::ProtectedCell);
        }
        Ok(())
    }

    /// Whether a building may stand on `cell`. It may replace a road.
    pub(super) fn validate_build_cell(&self, cell: Cell) -> Result<(), GameError> {
        self.validate_open_cell(cell)?;
        self.require_secured(cell)?;
        self.validate_free_cell(cell)
    }

    /// Whether the settlement may use the land at `cell`.
    pub(super) fn require_secured(&self, cell: Cell) -> Result<(), GameError> {
        match self
            .region_at(cell)
            .map(|region| self.regions[region].status)
        {
            None | Some(RegionStatus::Claimed) => Ok(()),
            Some(RegionStatus::Unknown) => Err(GameError::RegionUnknown),
            Some(RegionStatus::Discovered | RegionStatus::Lost) => Err(GameError::RegionNotSecured),
        }
    }

    pub(super) fn validate_free_cell(&self, cell: Cell) -> Result<(), GameError> {
        let occupied = self
            .buildings
            .iter()
            .any(|(_, building)| building.cell == cell && building.kind != BuildingKind::Road);
        if occupied || self.unit_uses_cell(cell) {
            return Err(GameError::CellOccupied);
        }
        Ok(())
    }

    pub(super) fn validate_blocking_build(
        &self,
        cell: Cell,
        hypothetical_sawmill: Option<Cell>,
    ) -> Result<(), GameError> {
        if !self.routes_remain_open(Some(cell))
            || !self.all_sawmills_accessible(Some(cell), hypothetical_sawmill)
            || !self.worker_routes_remain_open(Some(cell))
            || !self.construction_sites_accessible(cell)
        {
            return Err(GameError::PathBlocked);
        }
        Ok(())
    }

    pub(super) fn require_wood(&self, amount: u32) -> Result<(), GameError> {
        if self.wood() < amount {
            Err(GameError::InsufficientWood)
        } else {
            Ok(())
        }
    }

    pub(super) fn spend_wood(&mut self, amount: u32) {
        self.spend_settlement_wood(amount);
    }

    fn wave_definition(&self, wave_number: u32) -> Result<(WaveRules, u16), GameError> {
        if self.rules.raids.wave_plan.is_explicit() {
            let wave = self
                .rules
                .raids
                .wave_plan
                .wave(wave_number)
                .or_else(|| self.endless_wave(wave_number))
                .ok_or(GameError::ScenarioComplete)?;
            Ok((wave, wave.total_raiders()))
        } else {
            Ok((WaveRules::EMPTY, self.rules.raids.raiders_per_wave))
        }
    }

    pub(super) fn start_wave(&mut self) -> Result<Event, GameError> {
        let (next_wave, raiders) = self.check_start_wave()?;
        self.day_ticks_remaining = 0;
        self.raid_rally_ticks_remaining = self.rules.cycle.raid_rally_ticks;
        self.recall_people_for_raid();

        Ok(Event::WaveStarted {
            wave: next_wave,
            raiders,
            rally_ticks: self.rules.cycle.raid_rally_ticks,
        })
    }

    fn begin_wave_after_rally(&mut self) {
        debug_assert_eq!(self.raid_rally_ticks_remaining, 0);
        debug_assert!(!self.is_night());
        let next_wave = self.wave.saturating_add(1);
        let (wave, remaining_raiders) = self
            .wave_definition(next_wave)
            .expect("a rally can only begin for a validated next wave");
        let remaining_in_group = wave.group(0).map_or(0, |group| group.count);
        self.wave = next_wave;
        self.wave_schedule = WaveSchedule {
            remaining_raiders,
            spawn_ticks_remaining: 0,
            wave,
            group_index: 0,
            remaining_in_group,
        };
        if self.rules.cycle.pause_economy_during_raids {
            self.shelter_people_for_raid();
        }
        self.spawn_next_scheduled_raider();
    }

    /// Raider groups of the raid that is running or, by day, of the next one.
    /// Empty once the scenario has no further raid.
    #[must_use]
    pub fn announced_raiders(&self) -> Vec<WaveGroupRules> {
        let wave_number = if self.is_night() {
            self.wave
        } else {
            self.wave.saturating_add(1)
        };
        match self.wave_definition(wave_number) {
            Err(_) => Vec::new(),
            Ok((wave, total)) if wave.group_count == 0 => vec![WaveGroupRules {
                archetype: RaiderArchetype::Basic,
                count: total,
            }],
            Ok((wave, _)) => wave.groups[..usize::from(wave.group_count)].to_vec(),
        }
    }

    fn scheduled_wave_total(&self) -> u16 {
        if self.wave_schedule.wave.group_count == 0 {
            self.rules.raids.raiders_per_wave
        } else {
            self.wave_schedule.wave.total_raiders()
        }
    }

    fn scheduled_raider_archetype(&self) -> RaiderArchetype {
        self.wave_schedule
            .wave
            .group(usize::from(self.wave_schedule.group_index))
            .map_or(RaiderArchetype::Basic, |group| group.archetype)
    }

    fn advance_explicit_wave_group(&mut self) {
        if self.wave_schedule.wave.group_count == 0 || self.wave_schedule.remaining_in_group == 0 {
            return;
        }
        self.wave_schedule.remaining_in_group -= 1;
        if self.wave_schedule.remaining_in_group == 0 && self.wave_schedule.remaining_raiders > 0 {
            self.wave_schedule.group_index = self.wave_schedule.group_index.saturating_add(1);
            self.wave_schedule.remaining_in_group = self
                .wave_schedule
                .wave
                .group(usize::from(self.wave_schedule.group_index))
                .map_or(0, |group| group.count);
        }
    }

    fn spawn_next_scheduled_raider(&mut self) {
        if self.wave_schedule.remaining_raiders == 0 {
            self.wave_schedule.spawn_ticks_remaining = 0;
            return;
        }

        let spawned = self
            .scheduled_wave_total()
            .saturating_sub(self.wave_schedule.remaining_raiders);
        let offset = (mix64(self.seed ^ u64::from(self.wave)) % 4) as usize;
        let entrances = self.raid_entrances();
        let entrance = entrances[(usize::from(spawned) + offset) % entrances.len()];
        let archetype = self.scheduled_raider_archetype();
        self.spawn_raider_as(entrance, archetype);
        self.wave_schedule.remaining_raiders -= 1;
        self.advance_explicit_wave_group();
        self.wave_schedule.spawn_ticks_remaining = if self.wave_schedule.remaining_raiders == 0 {
            0
        } else {
            self.rules.raids.spawn_interval_ticks
        };
    }

    fn advance_wave_spawn_schedule(&mut self) {
        if self.wave_schedule.remaining_raiders == 0 {
            return;
        }

        self.wave_schedule.spawn_ticks_remaining =
            self.wave_schedule.spawn_ticks_remaining.saturating_sub(1);
        if self.wave_schedule.spawn_ticks_remaining == 0 {
            self.spawn_next_scheduled_raider();
        }
    }

    /// Advance one deterministic simulation step directly.
    ///
    /// This is intentionally not an application/CQRS operation. Callers that own the simulation
    /// clock should use this hot path rather than serializing a synthetic tick command.
    pub fn advance_tick(&mut self) -> Event {
        self.advance_tick_with_cues().0
    }

    /// The same step, together with what there is to show for it.
    pub fn advance_tick_with_cues(&mut self) -> (Event, Vec<TickCue>) {
        self.tick = self.tick.saturating_add(1);
        self.run_forest_regrowth_system();
        let was_rallying = self.is_rallying();
        let had_active_wave = self.is_night();
        let economy_paused = had_active_wave && self.rules.cycle.pause_economy_during_raids;
        let mut report = TickReport::default();
        if economy_paused {
            self.run_person_retreat_system();
        } else {
            self.run_person_logistics_system(&mut report);
        }

        let mut wave_active_this_tick = had_active_wave;
        if was_rallying {
            self.raid_rally_ticks_remaining = self.raid_rally_ticks_remaining.saturating_sub(1);
            if self.raid_rally_ticks_remaining == 0 && self.town_health() > 0 {
                self.begin_wave_after_rally();
                wave_active_this_tick = true;
            }
        } else if !had_active_wave && self.rules.cycle.automatic_raids {
            self.day_ticks_remaining = self.day_ticks_remaining.saturating_sub(1);
            if self.day_ticks_remaining == 0 && self.town_health() > 0 {
                match self.start_wave() {
                    Ok(_) | Err(GameError::ScenarioComplete) => {}
                    Err(error) => {
                        panic!("expired peaceful day could not begin its raid rally: {error:?}")
                    }
                }
            }
        } else if had_active_wave {
            self.advance_wave_spawn_schedule();
        }

        self.run_tower_attack_system(&mut report);
        let killed = self.run_projectile_system(&mut report);
        report.kills = u16::try_from(killed.len()).unwrap_or(u16::MAX);
        for entity in killed {
            self.drop_raider_cargo(entity, &mut report);
            self.despawn_raider(entity);
        }
        self.run_raider_movement_system(&mut report);
        let completed_wave =
            if wave_active_this_tick && !self.is_night() && self.completed_waves < self.wave {
                self.completed_waves = self.wave;
                self.day_ticks_remaining = self.rules.cycle.day_length_ticks;
                Some(self.wave)
            } else {
                None
            };

        self.track_objectives(&report);

        let event = Event::TickAdvanced {
            tick: self.tick,
            shots: report.shots,
            impacts: report.impacts,
            kills: report.kills,
            wood_produced: report.wood_produced,
            wood_picked_up: report.wood_picked_up,
            wood_delivered: report.wood_delivered,
            towers_completed: report.towers_completed,
            buildings_completed: report.buildings_completed,
            wood_stolen: report.wood_stolen,
            wood_escaped: report.wood_escaped,
            wood_dropped: report.wood_dropped,
            wood_recovered: report.wood_recovered,
            wood_used_for_repairs: report.wood_used_for_repairs,
            health_repaired: report.health_repaired,
            building_damage: report.building_damage,
            buildings_destroyed: report.buildings_destroyed,
            ammunition_made: report.ammunition_made,
            ammunition_delivered: report.ammunition_delivered,
            regions_discovered: report.regions_discovered,
            regions_claimed: report.regions_claimed,
            regions_lost: report.regions_lost,
            town_damage: report.town_damage,
            completed_wave,
        };
        (event, report.cues)
    }
}
