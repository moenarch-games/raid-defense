use super::*;

const FOREST_MIN_DISTANCE_SQ: i32 = 9;
const FOREST_TOWN_CLEARANCE: i16 = 3;
const FOREST_LATTICE_PERIOD: i16 = 3;
const FOREST_LATTICE_VARIANTS: usize = 9;

impl GameState {
    /// Put up the rocks that give the scenario's map its shape.
    pub(super) fn spawn_landmarks(&mut self) {
        let map = self.rules.map;
        for cell in &map.landmarks[..usize::from(map.landmark_count)] {
            self.found_building(BuildingKind::Rock, *cell, None);
        }
    }

    pub(super) fn spawn_seeded_forests(&mut self) {
        let desired = usize::from(self.rules.economy.forest_tile_count);
        let mut candidates = Vec::new();
        for z in 0..GRID_HEIGHT {
            for x in 0..GRID_WIDTH {
                let cell = Cell::new(x, z);
                if self.forest_candidate_cell(cell) && !self.cell_has_building(cell) {
                    candidates.push(cell);
                }
            }
        }
        candidates.sort_by_key(|cell| {
            let index = i64::from(cell.z) * i64::from(GRID_WIDTH) + i64::from(cell.x);
            let index = index.unsigned_abs();
            (
                mix64(self.seed ^ index.wrapping_mul(0x9e37_79b9)),
                cell.z,
                cell.x,
            )
        });

        let gates = self.home_gate_cells();
        let primary = self.select_forest_cells(&candidates, desired, &gates);
        let selected = if primary.len() == desired {
            primary
        } else {
            self.select_lattice_forest_cells(&candidates, desired)
                .unwrap_or(primary)
        };
        assert_eq!(
            selected.len(),
            desired,
            "forest_tile_count exceeds deterministic seeded layout capacity"
        );

        for cell in selected {
            self.spawn_forest_cell(cell, self.rules.economy.forest_tile_wood);
        }
    }

    /// Cells of the gates that the scenario's map has.
    fn home_gate_cells(&self) -> Vec<Cell> {
        Edge::ALL
            .into_iter()
            .filter(|edge| self.rules.map.has_gate(*edge))
            .map(Edge::spawn_cell)
            .collect()
    }

    /// Pick well spread cells in the given order that leave every one of
    /// `starts` connected to the Town Hall.
    pub(super) fn select_forest_cells(
        &self,
        candidates: &[Cell],
        desired: usize,
        starts: &[Cell],
    ) -> Vec<Cell> {
        let mut probe = self.clone();
        let mut selected = Vec::with_capacity(desired);
        for &cell in candidates {
            if selected.len() >= desired {
                break;
            }
            if selected
                .iter()
                .any(|other| cell_distance_sq(cell, *other) < FOREST_MIN_DISTANCE_SQ)
            {
                continue;
            }
            if !probe.connected_to_town(starts, Some(cell)) {
                continue;
            }

            probe.spawn_forest_cell(cell, 0);
            selected.push(cell);
        }
        selected
    }

    fn select_lattice_forest_cells(
        &self,
        candidates: &[Cell],
        desired: usize,
    ) -> Option<Vec<Cell>> {
        let first_variant = usize::try_from(mix64(self.seed) % 9).unwrap_or_default();
        for offset in 0..FOREST_LATTICE_VARIANTS {
            let variant = (first_variant + offset) % FOREST_LATTICE_VARIANTS;
            let x_residue = i16::try_from(variant % 3).unwrap_or_default();
            let z_residue = i16::try_from(variant / 3).unwrap_or_default();
            let lattice = candidates
                .iter()
                .copied()
                .filter(|cell| {
                    cell.x.rem_euclid(FOREST_LATTICE_PERIOD) == x_residue
                        && cell.z.rem_euclid(FOREST_LATTICE_PERIOD) == z_residue
                })
                .collect::<Vec<_>>();
            let selected = self.select_forest_cells(&lattice, desired, &self.home_gate_cells());
            if selected.len() == desired {
                return Some(selected);
            }
        }
        None
    }

    pub(super) fn spawn_forest_cell(&mut self, cell: Cell, wood: u32) {
        let entity = self.allocate_entity();
        self.transforms
            .insert(entity_key(entity), Transform::at_cell(cell));
        self.buildings.insert(
            entity_key(entity),
            Building {
                kind: BuildingKind::Forest,
                cell,
            },
        );
        self.invalidate_navigation();
        self.storage.insert(
            entity_key(entity),
            ResourceStorage {
                wood,
                wood_capacity: wood,
            },
        );
    }

    fn forest_candidate_cell(&self, cell: Cell) -> bool {
        if cell.x <= 0 || cell.x >= GRID_WIDTH - 1 || cell.z <= 0 || cell.z >= GRID_HEIGHT - 1 {
            return false;
        }
        if is_town_cell(cell) || Edge::ALL.into_iter().any(|edge| edge.spawn_cell() == cell) {
            return false;
        }
        let town = town_center();
        (cell.x - town.x).abs() > FOREST_TOWN_CLEARANCE
            || (cell.z - town.z).abs() > FOREST_TOWN_CLEARANCE
    }

    pub(super) fn forest_count_internal(&self) -> usize {
        self.buildings
            .iter()
            .filter(|(_, building)| building.kind == BuildingKind::Forest)
            .count()
    }

    /// Time until a used up forest of this size is back.
    pub(super) fn forest_regrowth_duration_ticks(&self, forest_wood: u32) -> u64 {
        let capacity = u64::from(forest_wood);
        let amount = u64::from(self.rules.economy.forest_regrowth_amount);
        let recovery_cycles = capacity.saturating_add(amount - 1) / amount;
        recovery_cycles.saturating_mul(u64::from(self.rules.economy.forest_regrowth_interval_ticks))
    }

    pub(super) fn run_forest_regrowth_system(&mut self) {
        let mut ready = self
            .forest_regrowth_ready_tick
            .iter()
            .filter_map(|(forest, ready_tick)| (*ready_tick <= self.tick).then_some(*forest))
            .collect::<Vec<_>>();
        ready.sort_unstable();

        for forest in ready {
            let is_forest = self
                .buildings
                .get(entity_key(forest))
                .is_some_and(|building| building.kind == BuildingKind::Forest);
            if is_forest && let Some(storage) = self.storage.get_mut(entity_key(forest)) {
                storage.wood = storage.wood_capacity;
            }
            self.forest_regrowth_ready_tick.remove(&forest);
        }
    }

    pub(super) fn settlement_storage_ids(&self) -> Vec<EntityId> {
        let mut ids = self
            .buildings
            .iter()
            .filter_map(|(key, building)| {
                let stores = match building.kind {
                    BuildingKind::TownHall => true,
                    BuildingKind::StorageHouse => self.is_active_building(building),
                    BuildingKind::Outpost => self.under_construction.get(key).is_none(),
                    _ => false,
                };
                stores.then_some(key_entity(key))
            })
            .collect::<Vec<_>>();
        ids.sort_unstable();
        ids
    }

    pub(super) fn settlement_wood_total(&self) -> u32 {
        self.settlement_storage_ids()
            .into_iter()
            .filter_map(|entity| self.storage.get(entity_key(entity)))
            .fold(0_u32, |total, storage| total.saturating_add(storage.wood))
    }

    pub(super) fn settlement_wood_capacity_total(&self) -> u32 {
        self.settlement_storage_ids()
            .into_iter()
            .filter_map(|entity| self.storage.get(entity_key(entity)))
            .fold(0_u32, |total, storage| {
                total.saturating_add(storage.wood_capacity)
            })
    }

    pub(super) fn spend_settlement_wood(&mut self, amount: u32) {
        let mut remaining = amount;
        for entity in self.settlement_storage_ids() {
            if remaining == 0 {
                break;
            }
            let Some(storage) = self.storage.get_mut(entity_key(entity)) else {
                continue;
            };
            let spent = storage.wood.min(remaining);
            storage.wood -= spent;
            remaining -= spent;
        }
        debug_assert_eq!(remaining, 0, "callers must check available settlement wood");
    }

    pub(super) fn store_wood_at(&mut self, storage_entity: EntityId, amount: u32) -> u32 {
        let Some(storage) = self.storage.get_mut(entity_key(storage_entity)) else {
            return 0;
        };
        let available = storage.wood_capacity.saturating_sub(storage.wood);
        let stored = available.min(amount);
        storage.wood = storage.wood.saturating_add(stored);
        stored
    }

    pub(super) fn take_wood_at(&mut self, storage_entity: EntityId, amount: u32) -> u32 {
        let is_forest = self
            .buildings
            .get(entity_key(storage_entity))
            .is_some_and(|building| building.kind == BuildingKind::Forest);
        let capacity = self
            .storage
            .get(entity_key(storage_entity))
            .map_or(0, |storage| storage.wood_capacity);
        let regrowth_duration = is_forest.then(|| self.forest_regrowth_duration_ticks(capacity));
        let Some(storage) = self.storage.get_mut(entity_key(storage_entity)) else {
            return 0;
        };
        let taken = storage.wood.min(amount);
        storage.wood -= taken;
        let depleted_forest = is_forest && taken > 0 && storage.wood == 0;
        if depleted_forest {
            let ready_tick = self
                .tick
                .saturating_add(regrowth_duration.expect("forest duration must be available"));
            self.forest_regrowth_ready_tick
                .entry(storage_entity)
                .or_insert(ready_tick);
        }
        taken
    }

    pub(super) fn nearest_storage_with_capacity(
        &self,
        start: Cell,
        extra_block: Option<Cell>,
    ) -> Option<EntityId> {
        let mut candidates = self
            .settlement_storage_ids()
            .into_iter()
            .filter_map(|entity| {
                self.count_work(|work| work.logistics_candidate_searches += 1);
                let storage = self.storage.get(entity_key(entity))?;
                if storage.wood >= storage.wood_capacity {
                    return None;
                }
                let goals = self.storage_goal_cells(entity, extra_block);
                let distance = self.path_distance_to_any(start, &goals, extra_block)?;
                Some((distance, entity))
            })
            .collect::<Vec<_>>();
        candidates.sort_unstable();
        candidates.first().map(|(_, entity)| *entity)
    }

    pub(super) fn nearest_storage_with_wood_for_site(
        &self,
        site: EntityId,
        worker_start: Cell,
    ) -> Option<EntityId> {
        // Walk the retained per-site ranking and stop at the first stocked node
        // the worker can reach. This picks the same node as a full scan
        // (minimum site distance, then entity id) while a hauler re-checking
        // its source each step examines only the nodes ahead of its choice.
        self.construction_source_ranking(site)
            .iter()
            .copied()
            .find(|&entity| {
                self.count_work(|work| work.logistics_candidate_searches += 1);
                self.storage
                    .get(entity_key(entity))
                    .is_some_and(|storage| storage.wood > 0)
                    && self
                        .path_distance_to_any(
                            worker_start,
                            &self.storage_goal_cells(entity, None),
                            None,
                        )
                        .is_some()
            })
    }

    /// Like [`Self::nearest_storage_with_wood_for_site`], but only examines
    /// `storage_ids` (settlement storage nodes, e.g. a per-tick index of the
    /// stocked ones). The choice among the examined nodes is identical.
    pub(super) fn nearest_storage_with_wood_for_site_among(
        &self,
        site: EntityId,
        worker_start: Cell,
        storage_ids: &[EntityId],
    ) -> Option<EntityId> {
        let site_cell = self.buildings.get(entity_key(site))?.cell;
        let site_goals = self.adjacent_walkable_cells(site_cell, None);
        let mut candidates = storage_ids
            .iter()
            .copied()
            .filter_map(|entity| {
                self.count_work(|work| work.logistics_candidate_searches += 1);
                let storage = self.storage.get(entity_key(entity))?;
                if storage.wood == 0 {
                    return None;
                }
                let storage_goals = self.storage_goal_cells(entity, None);
                self.path_distance_to_any(worker_start, &storage_goals, None)?;
                let site_distance = self.distance_between_goal_sets(&storage_goals, &site_goals)?;
                Some((site_distance, entity))
            })
            .collect::<Vec<_>>();
        candidates.sort_unstable();
        candidates.first().map(|(_, entity)| *entity)
    }

    pub(super) fn nearest_raider_storage(&self, start: Cell) -> EntityId {
        let mut candidates = self
            .settlement_storage_ids()
            .into_iter()
            .filter_map(|entity| {
                let storage = self.storage.get(entity_key(entity))?;
                if storage.wood == 0 {
                    return None;
                }
                let goals = self.storage_goal_cells(entity, None);
                let distance = self.path_distance_to_any(start, &goals, None)?;
                Some((distance, entity))
            })
            .collect::<Vec<_>>();
        candidates.sort_unstable();
        candidates
            .first()
            .map_or(TOWN_ENTITY, |(_, entity)| *entity)
    }

    pub(super) fn storage_goal_cells(
        &self,
        entity: EntityId,
        extra_block: Option<Cell>,
    ) -> Vec<Cell> {
        if entity == TOWN_ENTITY {
            return town_goal_cells();
        }
        let Some(building) = self.buildings.get(entity_key(entity)) else {
            return Vec::new();
        };
        self.adjacent_walkable_cells(building.cell, extra_block)
    }

    pub(super) fn storage_reached(&self, entity: EntityId, cell: Cell) -> bool {
        self.storage_goal_cells(entity, None).contains(&cell)
    }

    /// Unfinished buildings in placement order.
    pub(super) fn construction_sites(&self) -> Vec<EntityId> {
        let mut sites = self
            .under_construction
            .keys()
            .map(key_entity)
            .filter(|site| self.is_active(*site))
            .collect::<Vec<_>>();
        sites.sort_unstable();
        sites
    }

    pub(super) fn is_under_construction(&self, entity: EntityId) -> bool {
        self.under_construction.get(entity_key(entity)).is_some()
    }

    pub(super) fn construction_remaining(&self, site: EntityId) -> u32 {
        self.storage.get(entity_key(site)).map_or(0, |storage| {
            storage.wood_capacity.saturating_sub(storage.wood)
        })
    }

    pub(super) fn deliver_construction_wood(&mut self, site: EntityId, amount: u16) -> u16 {
        let stored = self.store_wood_at(site, u32::from(amount));
        u16::try_from(stored).unwrap_or(u16::MAX)
    }

    /// Put a building to work once all its wood has arrived.
    pub(super) fn complete_construction_if_ready(
        &mut self,
        site: EntityId,
        report: &mut TickReport,
    ) {
        let key = entity_key(site);
        if !self.is_under_construction(site) || self.construction_remaining(site) > 0 {
            return;
        }
        self.under_construction.remove(key);
        self.storage.remove(key);
        if let Some(mut tower) = self.towers.get(key).copied() {
            tower.level = 1;
            self.towers.insert(key, tower);
            self.attacks
                .insert(key, attack_for(self.rules, tower.archetype, 1, 0));
            let capacity = self.rules.tower(tower.archetype).ammunition_capacity;
            if capacity > 0 {
                self.ammunition.insert(
                    key,
                    AmmunitionStock {
                        stored: 0,
                        capacity,
                    },
                );
            }
            report.towers_completed = report.towers_completed.saturating_add(1);
        } else if self
            .buildings
            .get(key)
            .is_some_and(|building| building.kind == BuildingKind::Outpost)
        {
            self.claim_region_with(site, report);
        } else {
            report.buildings_completed = report.buildings_completed.saturating_add(1);
        }
    }

    pub(super) fn adjacent_walkable_cells(
        &self,
        cell: Cell,
        extra_block: Option<Cell>,
    ) -> Vec<Cell> {
        neighbors(cell)
            .filter(|candidate| !self.path_cell_blocked(*candidate, extra_block))
            .collect()
    }

    pub(super) fn distance_between_goal_sets(
        &self,
        starts: &[Cell],
        goals: &[Cell],
    ) -> Option<u32> {
        starts
            .iter()
            .filter_map(|start| self.path_distance_to_any(*start, goals, None))
            .min()
    }
}

fn cell_distance_sq(a: Cell, b: Cell) -> i32 {
    let dx = i32::from(a.x - b.x);
    let dz = i32::from(a.z - b.z);
    dx.saturating_mul(dx).saturating_add(dz.saturating_mul(dz))
}
