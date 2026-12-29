use super::*;

/// Live raiders bucketed by grid cell for one targeting pass.
///
/// Tower targeting examines only the raiders in the cells overlapped by the
/// tower's range square, so its candidate work follows the local candidate set
/// rather than every raider on the map.
pub(super) struct RaiderCellIndex {
    cells: Vec<Vec<EntityId>>,
}

impl RaiderCellIndex {
    fn cell(&self, x: i16, z: i16) -> &[EntityId] {
        cell_index(Cell::new(x, z))
            .and_then(|index| self.cells.get(index))
            .map_or(&[], Vec::as_slice)
    }
}

fn grid_axis_cell(milli: i64, last: i16) -> i16 {
    let cell = milli.div_euclid(i64::from(CELL_SCALE));
    i16::try_from(cell.clamp(0, i64::from(last))).unwrap_or(last)
}

impl GameState {
    pub(super) fn run_tower_attack_system(&mut self, report: &mut TickReport) {
        let mut tower_ids = self
            .towers
            .iter()
            .filter_map(|(key, tower)| {
                (tower.level > 0 && self.is_active(key_entity(key))).then_some(key_entity(key))
            })
            .collect::<Vec<_>>();
        tower_ids.sort_unstable();

        // Most ticks are peaceful; ready towers then have nothing to look for.
        let no_raiders = self.raiders.keys().next().is_none();
        let mut raider_index = None;
        for tower in tower_ids {
            let Some(mut attack) = self.attacks.get(entity_key(tower)).copied() else {
                continue;
            };
            if attack.cooldown_remaining > 0 {
                attack.cooldown_remaining -= 1;
                self.attacks.insert(entity_key(tower), attack);
                continue;
            }

            if no_raiders {
                continue;
            }
            let tower_component = self
                .towers
                .get(entity_key(tower))
                .copied()
                .expect("tower ids come from the tower component store");
            let rules = self.rules.tower(tower_component.archetype);
            // Checked before the search for a target: an empty tower stays silent.
            if rules.ammunition_capacity > 0 && self.ammunition_stock(tower).stored == 0 {
                continue;
            }
            if !self.is_crewed(tower, rules.crew) {
                continue;
            }
            let index = raider_index.get_or_insert_with(|| self.raider_cell_index());
            let Some(target) =
                self.target_for_tower_in(tower, attack.range_milli, rules.targeting, index)
            else {
                continue;
            };
            if rules.ammunition_capacity > 0 {
                self.take_ammunition(tower, 1);
            }
            let tower_position = self
                .transforms
                .get(entity_key(tower))
                .copied()
                .expect("towers always have transforms");
            let projectile_entity = self.allocate_entity();
            self.transforms
                .insert(entity_key(projectile_entity), tower_position);
            self.projectiles.insert(
                entity_key(projectile_entity),
                Projectile {
                    target,
                    damage: attack.damage,
                    speed_milli: attack.projectile_speed_milli,
                    archetype: tower_component.archetype,
                },
            );

            report.shots = report.shots.saturating_add(1);
            attack.cooldown_remaining = attack.cooldown_ticks;
            self.attacks.insert(entity_key(tower), attack);
        }
    }

    pub(super) fn run_projectile_system(&mut self, report: &mut TickReport) -> Vec<EntityId> {
        let mut ids = self.projectiles.keys().map(key_entity).collect::<Vec<_>>();
        ids.sort_unstable();
        let mut killed = Vec::new();
        let mut despawn = Vec::new();
        // Raiders stand still while projectiles move, so one index serves all.
        let mut raider_index = None;

        for entity in ids {
            let Some(projectile) = self.projectiles.get(entity_key(entity)).copied() else {
                continue;
            };
            let Some(target_health) = self.health.get(entity_key(projectile.target)).copied()
            else {
                despawn.push(entity);
                continue;
            };
            if target_health.current == 0 {
                despawn.push(entity);
                continue;
            }
            let Some(position) = self.transforms.get(entity_key(entity)).copied() else {
                despawn.push(entity);
                continue;
            };
            let Some(target_position) = self.transforms.get(entity_key(projectile.target)).copied()
            else {
                despawn.push(entity);
                continue;
            };

            let dx = i64::from(target_position.x_milli - position.x_milli);
            let dz = i64::from(target_position.z_milli - position.z_milli);
            let distance_sq = dx * dx + dz * dz;
            let speed = i64::from(projectile.speed_milli);

            if distance_sq <= speed * speed {
                report.impacts = report.impacts.saturating_add(1);
                report.cues.push(TickCue::Impact {
                    archetype: projectile.archetype,
                    at: target_position,
                });
                despawn.push(entity);
                let radius = self.rules.tower(projectile.archetype).splash_radius_milli;
                let victims = if radius > 0 {
                    let index = raider_index.get_or_insert_with(|| self.raider_cell_index());
                    self.raiders_within(target_position, radius, index)
                } else {
                    vec![projectile.target]
                };
                for raider in victims {
                    if self.hit_raider(raider, projectile.damage, projectile.archetype) {
                        killed.push(raider);
                    }
                }
                continue;
            }

            let distance = i64::try_from(integer_sqrt(distance_sq as u64))
                .unwrap_or(i64::MAX)
                .max(1);
            let step_x = dx * speed / distance;
            let step_z = dz * speed / distance;
            let next = Transform {
                x_milli: position
                    .x_milli
                    .saturating_add(saturating_i64_to_i32(step_x)),
                z_milli: position
                    .z_milli
                    .saturating_add(saturating_i64_to_i32(step_z)),
            };
            self.transforms.insert(entity_key(entity), next);
        }

        for entity in despawn {
            self.despawn_projectile(entity);
        }
        killed.sort_unstable();
        killed.dedup();
        killed
    }

    /// Live raiders within `radius` of a point, in ascending entity order,
    /// examining only the cells the circle overlaps.
    fn raiders_within(
        &self,
        center: Transform,
        radius: i32,
        index: &RaiderCellIndex,
    ) -> Vec<EntityId> {
        let radius = i64::from(radius);
        let (x, z) = (i64::from(center.x_milli), i64::from(center.z_milli));
        let mut found = Vec::new();
        for cell_z in grid_axis_cell(z - radius, WORLD_HEIGHT - 1)
            ..=grid_axis_cell(z + radius, WORLD_HEIGHT - 1)
        {
            for cell_x in grid_axis_cell(x - radius, WORLD_WIDTH - 1)
                ..=grid_axis_cell(x + radius, WORLD_WIDTH - 1)
            {
                for &raider in index.cell(cell_x, cell_z) {
                    let Some(position) = self.transforms.get(entity_key(raider)) else {
                        continue;
                    };
                    let dx = i64::from(position.x_milli) - x;
                    let dz = i64::from(position.z_milli) - z;
                    if dx * dx + dz * dz <= radius * radius {
                        found.push(raider);
                    }
                }
            }
        }
        found.sort_unstable();
        found
    }

    /// Apply one hit, scaled by how well the tower copes with the raider's
    /// armor. Returns whether the raider died of it.
    fn hit_raider(&mut self, raider: EntityId, damage: u16, tower: TowerArchetype) -> bool {
        let armor = self.raider_armor(raider);
        let damage = self
            .rules
            .tower(tower)
            .effectiveness
            .damage_against(damage, armor);
        let Some(health) = self.health.get_mut(entity_key(raider)) else {
            return false;
        };
        let was_alive = health.current > 0;
        health.current = health.current.saturating_sub(damage);
        was_alive && health.current == 0
    }

    pub(super) fn raider_cell_index(&self) -> RaiderCellIndex {
        let mut cells = vec![Vec::new(); grid_cell_count()];
        for key in self.raiders.keys() {
            let Some(transform) = self.transforms.get(key) else {
                continue;
            };
            if let Some(index) = cell_index(cell_for_transform(*transform)) {
                cells[index].push(key_entity(key));
            }
        }
        RaiderCellIndex { cells }
    }

    #[cfg(test)]
    pub(super) fn target_for_tower(&self, tower: EntityId, range_milli: i32) -> Option<EntityId> {
        self.target_for_tower_in(
            tower,
            range_milli,
            Targeting::Nearest,
            &self.raider_cell_index(),
        )
    }

    /// Best live raider within range for a way of targeting (ties by distance,
    /// then entity id), examining only the
    /// raiders whose cell overlaps the tower's range square.
    pub(super) fn target_for_tower_in(
        &self,
        tower: EntityId,
        range_milli: i32,
        targeting: Targeting,
        index: &RaiderCellIndex,
    ) -> Option<EntityId> {
        let tower_position = *self.transforms.get(entity_key(tower))?;
        let range = i64::from(range_milli);
        let range_sq = range * range;
        let tower_x = i64::from(tower_position.x_milli);
        let tower_z = i64::from(tower_position.z_milli);
        let min_x = grid_axis_cell(tower_x - range, WORLD_WIDTH - 1);
        let max_x = grid_axis_cell(tower_x + range, WORLD_WIDTH - 1);
        let min_z = grid_axis_cell(tower_z - range, WORLD_HEIGHT - 1);
        let max_z = grid_axis_cell(tower_z + range, WORLD_HEIGHT - 1);

        let mut best: Option<(std::cmp::Reverse<u8>, i64, EntityId)> = None;
        let mut evaluated = 0_u64;
        for z in min_z..=max_z {
            for x in min_x..=max_x {
                for &entity in index.cell(x, z) {
                    evaluated += 1;
                    if !self
                        .health
                        .get(entity_key(entity))
                        .is_some_and(|health| health.current > 0)
                    {
                        continue;
                    }
                    let Some(position) = self.transforms.get(entity_key(entity)) else {
                        continue;
                    };
                    let dx = i64::from(position.x_milli) - tower_x;
                    let dz = i64::from(position.z_milli) - tower_z;
                    let distance_sq = dx * dx + dz * dz;
                    if distance_sq > range_sq {
                        continue;
                    }
                    let weight = match targeting {
                        Targeting::Nearest => 0,
                        Targeting::HeaviestArmor => self.raider_armor(entity) as u8,
                    };
                    let candidate = (std::cmp::Reverse(weight), distance_sq, entity);
                    if best.is_none_or(|current| candidate < current) {
                        best = Some(candidate);
                    }
                }
            }
        }
        self.count_work(|work| work.target_candidate_evaluations += evaluated);
        best.map(|(_, _, entity)| entity)
    }

    fn raider_armor(&self, raider: EntityId) -> ArmorClass {
        self.raiders
            .get(entity_key(raider))
            .map_or(ArmorClass::Light, |raider| {
                self.rules.raider(raider.archetype).armor
            })
    }

    pub(super) fn run_raider_movement_system(&mut self, report: &mut TickReport) {
        let mut raiders = self.raiders.keys().map(key_entity).collect::<Vec<_>>();
        raiders.sort_unstable();
        let mut town_damage = 0_u16;
        let mut finished = Vec::new();

        'raiders: for entity in raiders {
            let Some(mut movement) = self.movements.get(entity_key(entity)).copied() else {
                continue;
            };
            movement.progress_milli = movement.progress_milli.saturating_add(movement.speed_milli);

            // A raider may be fast enough to cross several cells in one tick.
            while movement.progress_milli >= CELL_SCALE as u16 {
                movement.progress_milli -= CELL_SCALE as u16;
                movement.from = movement.to;
                let mut raider = self
                    .raiders
                    .get(entity_key(entity))
                    .copied()
                    .expect("raider ids come from the raider store");

                if raider.escape.is_some_and(|exit| exit == movement.from) {
                    report.wood_escaped = report
                        .wood_escaped
                        .saturating_add(saturating_u16(raider.cargo_wood));
                    finished.push(entity);
                    continue 'raiders;
                }

                let store_gone = self
                    .buildings
                    .get(entity_key(raider.target_storage))
                    .is_none();
                if raider.escape.is_none()
                    && (store_gone || self.storage_reached(raider.target_storage, movement.from))
                {
                    let capacity = self.raider_wood_steal_amount(entity);
                    let stolen = self.take_wood_at(
                        raider.target_storage,
                        capacity.saturating_sub(raider.cargo_wood),
                    );
                    raider.cargo_wood = raider.cargo_wood.saturating_add(stolen);
                    report.wood_stolen = report.wood_stolen.saturating_add(saturating_u16(stolen));
                    let damage = self
                        .attacks
                        .get(entity_key(entity))
                        .map_or(0, |attack| attack.damage);
                    if stolen > 0 {
                        self.damage_looted_store(raider.target_storage, damage, report);
                    }

                    let next_storage = if raider.cargo_wood >= capacity {
                        None
                    } else {
                        self.nearest_stocked_storage_from_fields(movement.from)
                    };
                    if let Some(storage) = next_storage {
                        raider.target_storage = storage;
                    } else if raider.cargo_wood > 0 {
                        // Bags full, or nothing left to take: run for a gate.
                        raider.escape = Some(self.nearest_exit(movement.from));
                    } else if raider.target_storage == TOWN_ENTITY {
                        town_damage = town_damage.saturating_add(damage);
                        finished.push(entity);
                        continue 'raiders;
                    } else {
                        raider.target_storage = TOWN_ENTITY;
                    }
                    self.raiders.insert(entity_key(entity), raider);
                }

                let mut next = self.raider_next_step(raider, movement.from);
                if next.is_none() && raider.escape.is_none() && raider.target_storage != TOWN_ENTITY
                {
                    raider.target_storage = TOWN_ENTITY;
                    self.raiders.insert(entity_key(entity), raider);
                    next = self.raider_next_step(raider, movement.from);
                }
                let Some(next) = next else {
                    movement.to = movement.from;
                    self.movements.insert(entity_key(entity), movement);
                    self.transforms
                        .insert(entity_key(entity), Transform::at_cell(movement.from));
                    continue 'raiders;
                };
                movement.to = next;
                movement.speed_milli = self.speed_into(next, self.raider_speed(raider.archetype));
            }

            let transform = interpolate_transform(movement);
            self.movements.insert(entity_key(entity), movement);
            self.transforms.insert(entity_key(entity), transform);
        }

        if town_damage > 0
            && let Some(health) = self.health.get_mut(entity_key(TOWN_ENTITY))
        {
            health.current = health.current.saturating_sub(town_damage);
        }
        for entity in finished {
            self.despawn_raider(entity);
        }
        report.town_damage = report.town_damage.saturating_add(town_damage);
    }

    /// Next step toward a raider's exit or storage target along its retained
    /// distance field.
    fn raider_next_step(&self, raider: Raider, from: Cell) -> Option<Cell> {
        self.count_work(|work| work.path_follow_steps += 1);
        let goals = raider.escape.map_or_else(
            || self.storage_goal_cells(raider.target_storage, None),
            |exit| vec![exit],
        );
        self.with_distance_field(&goals, None, |field| field?.next_step(from))
    }

    /// Nearest settlement storage with wood by retained distance field.
    fn nearest_stocked_storage_from_fields(&self, start: Cell) -> Option<EntityId> {
        let mut candidates = self
            .settlement_storage_ids()
            .into_iter()
            .filter_map(|entity| {
                let storage = self.storage.get(entity_key(entity))?;
                if storage.wood == 0 {
                    return None;
                }
                let goals = self.storage_goal_cells(entity, None);
                let distance =
                    self.with_distance_field(&goals, None, |field| field?.distance(start))?;
                Some((distance, entity))
            })
            .collect::<Vec<_>>();
        candidates.sort_unstable();
        candidates.first().map(|(_, entity)| *entity)
    }

    /// Speed of a raider on open ground.
    fn raider_speed(&self, archetype: RaiderArchetype) -> u16 {
        if self.rules.raids.wave_plan.is_explicit() {
            self.rules.raider(archetype).speed_milli
        } else {
            self.rules.raids.speed_milli
        }
    }

    pub(super) fn raider_wood_steal_amount(&self, entity: EntityId) -> u32 {
        if self.rules.raids.wave_plan.is_explicit() {
            return self
                .raiders
                .get(entity_key(entity))
                .map_or(0, |raider| self.rules.raider(raider.archetype).wood_steal);
        }
        self.rules.raids.base_wood_steal.saturating_add(
            self.wave
                .saturating_sub(1)
                .saturating_mul(self.rules.raids.wood_steal_per_wave),
        )
    }

    #[cfg(test)]
    pub(super) fn spawn_raider(&mut self, edge: Edge) {
        self.spawn_raider_as(
            Entrance::new(edge, edge.spawn_cell()),
            RaiderArchetype::Basic,
        );
    }

    pub(super) fn spawn_raider_as(&mut self, entrance: Entrance, archetype: RaiderArchetype) {
        let from = entrance.cell;
        let target_storage = self.nearest_raider_storage(from);
        let goals = self.storage_goal_cells(target_storage, None);
        let to = self
            .next_path_step_to_any(from, &goals, None)
            .or_else(|| self.next_path_step_to_any(from, &town_goal_cells(), None))
            .expect("validated building placements keep every edge connected to town hall");
        let entity = self.allocate_entity();

        let speed_milli = self.speed_into(to, self.raider_speed(archetype));
        let (max_health, damage) = if self.rules.raids.wave_plan.is_explicit() {
            let profile = self.rules.raider(archetype);
            (self.endless_health(profile.health), profile.damage)
        } else {
            let wave_bonus = u16::try_from(self.wave.saturating_sub(1))
                .unwrap_or(u16::MAX)
                .saturating_mul(self.rules.raids.health_per_wave);
            let max_health = self.rules.raids.base_health.saturating_add(wave_bonus);
            let damage_steps =
                u16::try_from(self.wave / self.rules.raids.damage_increase_every_waves)
                    .unwrap_or(u16::MAX);
            let damage_bonus = damage_steps.saturating_mul(self.rules.raids.damage_increase_amount);
            (
                max_health,
                self.rules.raids.base_damage.saturating_add(damage_bonus),
            )
        };

        self.transforms
            .insert(entity_key(entity), Transform::at_cell(from));
        self.health.insert(
            entity_key(entity),
            Health {
                current: max_health,
                maximum: max_health,
            },
        );
        self.attacks.insert(
            entity_key(entity),
            Attack {
                damage,
                range_milli: 0,
                cooldown_ticks: 0,
                cooldown_remaining: 0,
                projectile_speed_milli: 0,
            },
        );
        self.raiders.insert(
            entity_key(entity),
            Raider {
                archetype,
                edge: entrance.edge,
                target_storage,
                cargo_wood: 0,
                escape: None,
            },
        );
        self.movements.insert(
            entity_key(entity),
            Movement {
                from,
                to,
                progress_milli: 0,
                speed_milli,
            },
        );
    }

    pub(super) fn spawn_person(&mut self) -> EntityId {
        let entity = self.allocate_entity();
        self.transforms
            .insert(entity_key(entity), Transform::at_cell(town_center()));
        self.health.insert(
            entity_key(entity),
            Health {
                current: self.rules.population.person_health,
                maximum: self.rules.population.person_health,
            },
        );
        self.people.insert(
            entity_key(entity),
            Person {
                state: PersonState::IdleAtTownHall,
                target_entity: None,
                duty: None,
                cargo_kind: CargoKind::Wood,
                cargo: 0,
                cargo_capacity: self.rules.population.carry_capacity,
            },
        );
        entity
    }

    pub(super) fn despawn_raider(&mut self, entity: EntityId) {
        let mut dependent_projectiles = self
            .projectiles
            .iter()
            .filter_map(|(key, projectile)| {
                (projectile.target == entity).then_some(key_entity(key))
            })
            .collect::<Vec<_>>();
        dependent_projectiles.sort_unstable();
        for projectile in dependent_projectiles {
            self.despawn_projectile(projectile);
        }

        let key = entity_key(entity);
        self.transforms.remove(key);
        self.health.remove(key);
        self.attacks.remove(key);
        self.raiders.remove(key);
        self.movements.remove(key);
        self.alive.remove(key);
    }

    pub(super) fn despawn_projectile(&mut self, entity: EntityId) {
        let key = entity_key(entity);
        self.transforms.remove(key);
        self.projectiles.remove(key);
        self.alive.remove(key);
    }

    pub(super) fn allocate_entity(&mut self) -> EntityId {
        let entity = self.next_entity;
        self.next_entity = self
            .next_entity
            .checked_add(1)
            .expect("entity id space exhausted");
        self.spawn_entity(entity);
        entity
    }

    pub(super) fn spawn_entity(&mut self, entity: EntityId) {
        let inserted = self.alive.insert(entity_key(entity));
        assert!(inserted, "entity ids must be unique");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raiders_crossing_cells(state: &mut GameState) {
        let raiders = state.raiders.keys().collect::<Vec<_>>();
        for key in raiders {
            let movement = state
                .movements
                .get_mut(key)
                .expect("spawned raider must move");
            movement.progress_milli = (CELL_SCALE as u16).saturating_sub(movement.speed_milli);
        }
    }

    #[test]
    fn raider_distance_field_matches_existing_bfs_routes() {
        let state = GameState::new(0x5eed);
        let goals = town_goal_cells();
        let town_raider = Raider {
            archetype: RaiderArchetype::Basic,
            edge: Edge::North,
            target_storage: TOWN_ENTITY,
            cargo_wood: 0,
            escape: None,
        };

        for z in 0..GRID_HEIGHT {
            for x in 0..GRID_WIDTH {
                let cell = Cell::new(x, z);
                if state.path_cell_blocked(cell, None) {
                    continue;
                }
                assert_eq!(
                    state.raider_next_step(town_raider, cell),
                    state.next_path_step_to_any(cell, &goals, None),
                    "distance field must preserve deterministic BFS routing from {cell:?}"
                );
            }
        }
    }

    #[test]
    fn raiders_between_cells_do_no_navigation_work() {
        let mut state = GameState::new(17);
        state.wave = 1;
        state.spawn_raider(Edge::North);
        let before = state.work_counters();
        state.run_raider_movement_system(&mut TickReport::default());
        let after = state.work_counters();

        assert_eq!(after.flow_field_rebuilds, before.flow_field_rebuilds);
        assert_eq!(after.path_follow_steps, before.path_follow_steps);
    }

    #[test]
    fn raiders_crossing_cells_reuse_retained_fields_across_ticks() {
        let mut state = GameState::new(17);
        state.wave = 1;
        state.spawn_raider(Edge::North);
        state.spawn_raider(Edge::South);
        raiders_crossing_cells(&mut state);
        state.run_raider_movement_system(&mut TickReport::default());
        let warmed = state.work_counters();

        raiders_crossing_cells(&mut state);
        state.run_raider_movement_system(&mut TickReport::default());
        let after = state.work_counters();
        assert_eq!(after.flow_field_rebuilds, warmed.flow_field_rebuilds);
        assert_eq!(
            after.navigation_cells_visited,
            warmed.navigation_cells_visited
        );
        assert_eq!(after.path_follow_steps - warmed.path_follow_steps, 2);
    }

    #[test]
    fn field_retargeting_matches_existing_bfs_storage_choice() {
        let mut state = GameState::new(17);
        let storage_cell = (1..WORLD_HEIGHT - 1)
            .flat_map(|z| (1..WORLD_WIDTH - 1).map(move |x| Cell::new(x, z)))
            .find(|cell| {
                state
                    .validate_command(Command::PlaceStorageHouse {
                        x: cell.x,
                        z: cell.z,
                    })
                    .is_ok()
            })
            .expect("seeded map must expose an accepted storage-house cell");
        state
            .apply(Command::PlaceStorageHouse {
                x: storage_cell.x,
                z: storage_cell.z,
            })
            .expect("storage house should build");
        let storage_house = state
            .settlement_storage_ids()
            .into_iter()
            .find(|entity| *entity != TOWN_ENTITY)
            .expect("storage house must join settlement storage");
        let transferred = state.take_wood_at(TOWN_ENTITY, 20);
        assert_eq!(transferred, 20);
        assert_eq!(state.store_wood_at(storage_house, transferred), transferred);

        for z in 0..GRID_HEIGHT {
            for x in 0..GRID_WIDTH {
                let cell = Cell::new(x, z);
                if state.path_cell_blocked(cell, None) {
                    continue;
                }
                assert_eq!(
                    state
                        .nearest_stocked_storage_from_fields(cell)
                        .unwrap_or(TOWN_ENTITY),
                    state.nearest_raider_storage(cell),
                    "field retargeting must preserve BFS storage choice from {cell:?}"
                );
            }
        }
    }

    #[test]
    fn spatial_targeting_matches_a_full_raider_scan() {
        let mut state = GameState::new(23);
        state.wave = 1;
        for edge in Edge::ALL {
            for _ in 0..3 {
                state.spawn_raider(edge);
            }
        }
        // Spread raiders over many fixed-point positions.
        let raiders = state.raiders.keys().collect::<Vec<_>>();
        for (step, key) in raiders.into_iter().enumerate() {
            let offset = i32::try_from(step).unwrap() * 1_317;
            state.transforms.insert(
                key,
                Transform {
                    x_milli: (offset * 7) % (i32::from(GRID_WIDTH) * CELL_SCALE),
                    z_milli: (offset * 3) % (i32::from(GRID_HEIGHT) * CELL_SCALE),
                },
            );
        }
        let index = state.raider_cell_index();
        let tower = state.allocate_entity();
        for z in 0..GRID_HEIGHT {
            for x in 0..GRID_WIDTH {
                state
                    .transforms
                    .insert(entity_key(tower), Transform::at_cell(Cell::new(x, z)));
                for range in [0, 999, 1_000, 2_000, 2_500, 30_000] {
                    let tower_position = state.transforms.get(entity_key(tower)).copied().unwrap();
                    let expected = state
                        .raiders
                        .keys()
                        .filter_map(|key| {
                            let position = state.transforms.get(key)?;
                            let dx = i64::from(position.x_milli - tower_position.x_milli);
                            let dz = i64::from(position.z_milli - tower_position.z_milli);
                            let distance_sq = dx * dx + dz * dz;
                            (distance_sq <= i64::from(range) * i64::from(range))
                                .then_some((distance_sq, key_entity(key)))
                        })
                        .min()
                        .map(|(_, entity)| entity);
                    assert_eq!(
                        state.target_for_tower_in(tower, range, Targeting::Nearest, &index),
                        expected,
                        "tower at {x},{z} range {range}"
                    );
                }
            }
        }
    }
}
