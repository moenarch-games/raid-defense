//! Land beyond the home map: exploring it, claiming it with an outpost, and
//! losing it again.
//!
//! A region starts unknown. A worker walks there and surveys it, which reveals
//! it. Workers then carry wood to an outpost, and only the finished outpost
//! makes the land usable. If raiders destroy the outpost, everything built there
//! stays where it is but does nothing until a new outpost stands.

use super::*;

/// Side length of the home map and depth of a region, in cells.
const DEPTH: i16 = WORLD_WIDTH - GRID_WIDTH;

impl FrontierSide {
    /// First and last cell of the region on this side.
    #[must_use]
    pub const fn bounds(self) -> (Cell, Cell) {
        match self {
            Self::East => (
                Cell::new(GRID_WIDTH, 0),
                Cell::new(GRID_WIDTH + DEPTH - 1, GRID_HEIGHT - 1),
            ),
            Self::South => (
                Cell::new(0, GRID_HEIGHT),
                Cell::new(GRID_WIDTH - 1, GRID_HEIGHT + DEPTH - 1),
            ),
        }
    }

    const fn contains(self, cell: Cell) -> bool {
        let (first, last) = self.bounds();
        cell.x >= first.x && cell.x <= last.x && cell.z >= first.z && cell.z <= last.z
    }

    /// Where an expedition surveys the region from. It is always open ground.
    #[must_use]
    pub const fn survey_cell(self) -> Cell {
        let (first, last) = self.bounds();
        Cell::new((first.x + last.x) / 2, (first.z + last.z) / 2)
    }

    /// The home gate that the region's own gates replace.
    const fn home_edge(self) -> Edge {
        match self {
            Self::East => Edge::East,
            Self::South => Edge::South,
        }
    }

    /// Gates that raiders use once the region has been claimed: one at the far
    /// end and one on each side.
    #[must_use]
    pub const fn entrances(self) -> [Entrance; 3] {
        let (first, last) = self.bounds();
        let survey = self.survey_cell();
        match self {
            Self::East => [
                Entrance::new(Edge::East, Cell::new(last.x, survey.z)),
                Entrance::new(Edge::North, Cell::new(survey.x, first.z)),
                Entrance::new(Edge::South, Cell::new(survey.x, last.z)),
            ],
            Self::South => [
                Entrance::new(Edge::South, Cell::new(survey.x, last.z)),
                Entrance::new(Edge::West, Cell::new(first.x, survey.z)),
                Entrance::new(Edge::East, Cell::new(last.x, survey.z)),
            ],
        }
    }
}

impl GameState {
    fn region_side(&self, region: usize) -> FrontierSide {
        self.rules.frontier.regions[region].side
    }

    /// The region a cell belongs to, or `None` for the home map and for cells
    /// that this scenario does not have.
    pub(super) fn region_at(&self, cell: Cell) -> Option<usize> {
        (0..self.regions.len()).find(|region| self.region_side(*region).contains(cell))
    }

    pub(super) fn cell_exists(&self, cell: Cell) -> bool {
        is_home_cell(cell) || self.region_at(cell).is_some()
    }

    /// Whether the settlement may use the land at `cell`.
    pub(super) fn cell_is_secured(&self, cell: Cell) -> bool {
        self.region_at(cell)
            .is_none_or(|region| self.regions[region].status == RegionStatus::Claimed)
    }

    /// Whether a building works at all. Buildings in unsecured land stand idle,
    /// except for the outpost that is to secure it.
    pub(super) fn is_active_building(&self, building: &Building) -> bool {
        building.kind == BuildingKind::Outpost || self.cell_is_secured(building.cell)
    }

    pub(super) fn is_active(&self, entity: EntityId) -> bool {
        self.buildings
            .get(entity_key(entity))
            .is_none_or(|building| self.is_active_building(building))
    }

    /// Gates that raiders come through now. A claimed region moves the frontier
    /// outwards for good, even if its outpost is lost later.
    #[must_use]
    pub fn raid_entrances(&self) -> Vec<Entrance> {
        let mut entrances = Edge::ALL
            .into_iter()
            .filter(|edge| self.rules.map.has_gate(*edge))
            .filter(|edge| {
                (0..self.regions.len()).all(|region| {
                    !self.regions[region].opened || self.region_side(region).home_edge() != *edge
                })
            })
            .map(|edge| Entrance::new(edge, edge.spawn_cell()))
            .collect::<Vec<_>>();
        for region in 0..self.regions.len() {
            if self.regions[region].opened {
                entrances.extend(self.region_side(region).entrances());
            }
        }
        entrances
    }

    /// Gate cells of the home map and of every region of the scenario. Nothing
    /// may be built on them, whether they are in use yet or not.
    pub(super) fn is_entrance_cell(&self, cell: Cell) -> bool {
        Edge::ALL.into_iter().any(|edge| edge.spawn_cell() == cell)
            || (0..self.regions.len()).any(|region| {
                self.region_side(region)
                    .entrances()
                    .iter()
                    .any(|entrance| entrance.cell == cell)
            })
    }

    pub(super) fn spawn_regions(&mut self) {
        let frontier = self.rules.frontier;
        for region in &frontier.regions[..usize::from(frontier.region_count)] {
            self.regions.push(Region {
                status: RegionStatus::Unknown,
                survey_ticks_remaining: frontier.survey_ticks,
                opened: false,
            });
            self.spawn_region_forests(*region);
        }
    }

    /// Seeded like the home forests, and never where they would cut off one of
    /// the region's gates or the survey point.
    fn spawn_region_forests(&mut self, region: FrontierRegionRules) {
        let (first, last) = region.side.bounds();
        let survey = region.side.survey_cell();
        let mut candidates = (first.z..=last.z)
            .flat_map(|z| (first.x..=last.x).map(move |x| Cell::new(x, z)))
            .filter(|cell| *cell != survey && !self.is_entrance_cell(*cell))
            .collect::<Vec<_>>();
        candidates.sort_by_key(|cell| {
            let place = (i64::from(cell.x) << 16) ^ i64::from(cell.z);
            (
                mix64(self.seed ^ 0xf407_71e4 ^ place.unsigned_abs().wrapping_mul(0x9e37_79b9)),
                cell.z,
                cell.x,
            )
        });
        let mut starts = region
            .side
            .entrances()
            .map(|entrance| entrance.cell)
            .to_vec();
        starts.push(survey);
        let desired = usize::from(region.forest_tile_count);
        for cell in self.select_forest_cells(&candidates, desired, &starts) {
            self.spawn_forest_cell(cell, region.forest_tile_wood);
        }
    }

    pub(super) fn explore_region(&mut self, region: u8) -> Result<Event, GameError> {
        let explorer = self.check_explore_region(region)?;
        let start = self.person_cell(explorer);
        if let Some(mut person) = self.people.get(entity_key(explorer)).copied() {
            person.duty = Some(Duty::Explore(region));
            self.send_to_post(explorer, &mut person, start);
            self.people.insert(entity_key(explorer), person);
        }
        Ok(Event::ExpeditionStarted { region, explorer })
    }

    pub(super) fn check_explore_region(&self, region: u8) -> Result<EntityId, GameError> {
        if self.town_health() == 0 {
            return Err(GameError::GameOver);
        }
        let status = self
            .regions
            .get(usize::from(region))
            .ok_or(GameError::OutOfBounds)?
            .status;
        if status != RegionStatus::Unknown || self.explorer_of(region).is_some() {
            return Err(GameError::NothingToExplore);
        }
        if self.is_night() || self.is_rallying() {
            return Err(GameError::RaidRunning);
        }
        let goal = self.region_side(usize::from(region)).survey_cell();
        self.nearest_free_people(&[goal], 1)
            .first()
            .copied()
            .ok_or(GameError::NoFreeWorker)
    }

    pub(super) fn explorer_of(&self, region: u8) -> Option<EntityId> {
        self.people.iter().find_map(|(key, person)| {
            (person.duty == Some(Duty::Explore(region))).then_some(key_entity(key))
        })
    }

    pub(super) fn survey_goal_cells(&self, region: u8) -> Vec<Cell> {
        if usize::from(region) < self.regions.len() {
            vec![self.region_side(usize::from(region)).survey_cell()]
        } else {
            Vec::new()
        }
    }

    /// One tick of surveying. Progress is kept when a raid interrupts it.
    pub(super) fn work_on_survey(
        &mut self,
        explorer: EntityId,
        region: u8,
        report: &mut TickReport,
    ) {
        let Some(state) = self.regions.get_mut(usize::from(region)) else {
            return;
        };
        state.survey_ticks_remaining = state.survey_ticks_remaining.saturating_sub(1);
        if state.survey_ticks_remaining == 0 {
            state.status = RegionStatus::Discovered;
            report.regions_discovered = report.regions_discovered.saturating_add(1);
            self.end_duty(explorer);
        }
    }

    pub(super) fn place_outpost(&mut self, cell: Cell) -> Result<Event, GameError> {
        let cost = self.check_place_outpost(cell)?;
        let max_health = self.rules.frontier.outpost.max_health;
        let entity = self.found_building(BuildingKind::Outpost, cell, Some(max_health));
        self.start_construction(entity, cost);
        Ok(Event::OutpostStarted {
            entity,
            cell,
            wood_required: cost,
        })
    }

    pub(super) fn check_place_outpost(&self, cell: Cell) -> Result<u32, GameError> {
        self.require_buildable(Buildable::Outpost)?;
        self.validate_open_cell(cell)?;
        let Some(region) = self.region_at(cell) else {
            return Err(GameError::NotOnFrontier);
        };
        if self.regions[region].status == RegionStatus::Unknown {
            return Err(GameError::RegionUnknown);
        }
        let has_outpost = self.buildings.iter().any(|(_, building)| {
            building.kind == BuildingKind::Outpost && self.region_at(building.cell) == Some(region)
        });
        if has_outpost {
            return Err(GameError::OutpostExists);
        }
        self.validate_free_cell(cell)?;
        let cost = self.rules.frontier.outpost.wood_cost;
        self.require_wood(cost)?;
        self.validate_blocking_build(cell, None)?;
        // The region's gates open with the claim, so they must stay connected.
        let gates = self
            .region_side(region)
            .entrances()
            .map(|entrance| entrance.cell);
        if !self.site_reachable_from_town(cell, cell) || !self.connected_to_town(&gates, Some(cell))
        {
            return Err(GameError::PathBlocked);
        }
        Ok(cost)
    }

    /// The finished outpost secures its region and stores wood.
    pub(super) fn claim_region_with(&mut self, outpost: EntityId, report: &mut TickReport) {
        let Some(region) = self
            .buildings
            .get(entity_key(outpost))
            .and_then(|building| self.region_at(building.cell))
        else {
            return;
        };
        self.regions[region].status = RegionStatus::Claimed;
        self.regions[region].opened = true;
        self.storage.insert(
            entity_key(outpost),
            ResourceStorage {
                wood: 0,
                wood_capacity: self.rules.frontier.outpost.wood_capacity,
            },
        );
        self.invalidate_navigation();
        report.regions_claimed = report.regions_claimed.saturating_add(1);
    }

    /// The outpost on `cell` is gone and its region with it. What stands there
    /// stays, but people drop their work on it at once. They keep their cargo.
    pub(super) fn lose_region_at(&mut self, cell: Cell, report: &mut TickReport) {
        let Some(region) = self.region_at(cell) else {
            return;
        };
        if self.regions[region].status != RegionStatus::Claimed {
            return;
        }
        self.regions[region].status = RegionStatus::Lost;
        report.regions_lost = report.regions_lost.saturating_add(1);
        self.invalidate_navigation();

        let affected = self
            .people
            .iter()
            .filter(|(_, person)| person.duty.is_none())
            .filter(|(_, person)| {
                person
                    .target_entity
                    .and_then(|target| {
                        let key = entity_key(target);
                        self.buildings
                            .get(key)
                            .map(|building| building.cell)
                            .or_else(|| self.loot.get(key).copied())
                    })
                    .is_some_and(|target| self.region_at(target) == Some(region))
            })
            .map(|(key, _)| key_entity(key))
            .collect::<Vec<_>>();
        for entity in affected {
            self.drop_job(entity);
        }
    }

    /// How far the scenario's land reaches, for presentation.
    pub(super) fn world_extent(&self) -> (i16, i16) {
        (0..self.regions.len()).fold((GRID_WIDTH, GRID_HEIGHT), |(width, height), region| {
            let (_, last) = self.region_side(region).bounds();
            (width.max(last.x + 1), height.max(last.z + 1))
        })
    }

    pub(super) fn region_snapshots(&self) -> Vec<RegionSnapshot> {
        self.regions
            .iter()
            .enumerate()
            .map(|(index, region)| {
                let side = self.region_side(index);
                let (first, last) = side.bounds();
                let id = u8::try_from(index).unwrap_or(u8::MAX);
                RegionSnapshot {
                    id,
                    side,
                    status: region.status,
                    first,
                    last,
                    survey_ticks_remaining: region.survey_ticks_remaining,
                    explorer: self.explorer_of(id),
                }
            })
            .collect()
    }
}
