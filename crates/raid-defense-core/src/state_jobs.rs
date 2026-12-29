//! Which job an idle person takes next.
//!
//! Every kind of work posts its open amount on one [`JobBoard`]. People already
//! under way claim part of it, so nobody is sent for work that is covered. An
//! idle person goes through [`JOB_ORDER`] and takes the first job they can
//! reach. A new kind of work needs a [`JobKind`], its place in the order, its
//! open amount in [`GameState::job_board`], its choice of target in
//! [`GameState::pick_target`], and its claim in [`GameState::job_claim`].

use super::*;

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(super) enum JobKind {
    /// Bring wood to a construction site.
    Build,
    /// Bring wood to a damaged building and work on it.
    Repair,
    /// Bring dropped loot back into storage.
    Loot,
    /// Carry a sawmill's local stock into storage.
    Haul,
    /// Cut wood in a forest for a sawmill.
    Forest,
    /// Bring wood to a workshop.
    Supply,
    /// Turn a workshop's wood into ammunition. One person works there at a time.
    Craft,
    /// Bring ammunition to the magazine of a tower.
    Ammunition,
}

/// One step of the order in which an idle person looks for work.
#[derive(Clone, Copy)]
enum JobStep {
    Kind(JobKind),
    Repairs(RepairPriority),
}

const JOB_ORDER: [JobStep; 10] = [
    JobStep::Repairs(RepairPriority::High),
    JobStep::Kind(JobKind::Build),
    JobStep::Kind(JobKind::Ammunition),
    JobStep::Repairs(RepairPriority::Normal),
    JobStep::Kind(JobKind::Loot),
    JobStep::Kind(JobKind::Craft),
    JobStep::Kind(JobKind::Supply),
    JobStep::Kind(JobKind::Haul),
    JobStep::Kind(JobKind::Forest),
    JobStep::Repairs(RepairPriority::Low),
];

/// Open work for one tick's assignment pass. Entries disappear as soon as claims
/// cover them, so a person with nothing assignable examines no candidates.
#[derive(Default)]
struct JobBoard {
    /// Open amount of wood per job and target.
    open: BTreeMap<(JobKind, EntityId), u32>,
    /// Settlement storage nodes holding wood, in ascending entity order.
    stocked_storage: Vec<EntityId>,
    /// Sawmills with free local capacity, in ascending entity order.
    sawmills_with_capacity: Vec<EntityId>,
    /// Travel time from each open forest to the nearest sawmill with room.
    forest_to_sawmill: BTreeMap<EntityId, u32>,
}

type Claims = BTreeMap<(JobKind, EntityId), u32>;

impl JobBoard {
    fn targets(&self, kind: JobKind) -> impl Iterator<Item = (EntityId, u32)> + '_ {
        self.open
            .range((kind, EntityId::MIN)..=(kind, EntityId::MAX))
            .map(|((_, entity), amount)| (*entity, *amount))
    }

    fn has(&self, kind: JobKind) -> bool {
        self.targets(kind).next().is_some()
    }

    fn post(&mut self, kind: JobKind, entity: EntityId, amount: u32, claims: &Claims) {
        if amount > claimed(claims, kind, entity) {
            self.open.insert((kind, entity), amount);
        }
    }

    /// Drop a job once `claims` cover its whole amount.
    fn prune(&mut self, kind: JobKind, entity: EntityId, claims: &Claims) {
        if self
            .open
            .get(&(kind, entity))
            .is_some_and(|amount| *amount <= claimed(claims, kind, entity))
        {
            self.open.remove(&(kind, entity));
        }
    }
}

fn claimed(claims: &Claims, kind: JobKind, entity: EntityId) -> u32 {
    claims.get(&(kind, entity)).copied().unwrap_or(0)
}

impl GameState {
    /// The part of a job a person already takes care of.
    pub(super) fn job_claim(&self, person: &Person) -> Option<(JobKind, EntityId, u32)> {
        let load = u32::from(person.cargo_capacity);
        let carried = u32::from(person.cargo);
        let (kind, amount) = match person.state {
            PersonState::ToConstructionStorage => (JobKind::Build, load),
            PersonState::ToConstructionSite => (JobKind::Build, carried),
            PersonState::ToRepairStorage => (JobKind::Repair, load),
            PersonState::ToRepairSite | PersonState::Repairing => (JobKind::Repair, carried),
            PersonState::ToLoot => (JobKind::Loot, load),
            PersonState::ToSupplyStorage => (JobKind::Supply, load),
            PersonState::ToSupplySite => (JobKind::Supply, carried),
            PersonState::ToWorkshop | PersonState::Crafting => (JobKind::Craft, 1),
            PersonState::ToAmmunitionPickup => (
                JobKind::Ammunition,
                u32::from(self.rules.buildings.workshop.ammunition_per_trip),
            ),
            PersonState::ToAmmunitionDelivery => (JobKind::Ammunition, carried),
            PersonState::ToSawmillPickup => (JobKind::Haul, load),
            PersonState::ToForest | PersonState::HarvestingForest => {
                (JobKind::Forest, self.harvest_batch(person))
            }
            PersonState::IdleAtTownHall
            | PersonState::ToSawmill
            | PersonState::ToStorage
            | PersonState::ToTownHall
            | PersonState::ToShelter
            | PersonState::Sheltered
            | PersonState::ToPost
            | PersonState::AtPost => return None,
        };
        Some((kind, person.target_entity?, amount))
    }

    fn harvest_batch(&self, person: &Person) -> u32 {
        u32::from(person.cargo_capacity.min(self.rules.economy.sawmill_output))
    }

    pub(super) fn assign_idle_people(&mut self) {
        if self.is_rallying() {
            return;
        }

        let mut claims = Claims::new();
        for (_, person) in self.people.iter() {
            if let Some((kind, target, amount)) = self.job_claim(person) {
                let entry = claims.entry((kind, target)).or_default();
                *entry = entry.saturating_add(amount);
            }
        }

        // The board is built lazily, at most once per tick, the first time
        // someone needs a decision. Assignment itself never changes stored wood
        // or buildings, so the board stays valid for the whole pass; claims
        // shrink it as they grow.
        let mut board: Option<JobBoard> = None;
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
            if matches!(person.duty, Some(Duty::Explore(_))) && person.cargo == 0 {
                // The raid interrupted the expedition. It goes on where it stopped.
                self.send_to_post(entity, &mut person, start);
                self.people.insert(entity_key(entity), person);
                continue;
            }
            if person.cargo > 0 {
                // The raid interrupted this delivery. Take it up again, or wait
                // at the Town Hall until something can take the cargo.
                if !self.carry_cargo_onward(entity, &mut person, start) {
                    self.send_person_home(entity, &mut person, start);
                }
                self.people.insert(entity_key(entity), person);
            } else {
                let board = board.get_or_insert_with(|| self.job_board(&claims));
                if !self.take_next_job(entity, person, start, board, &claims) {
                    continue;
                }
            }

            let taken = self.people.get(entity_key(entity)).copied();
            if let Some((kind, target, amount)) = taken.and_then(|person| self.job_claim(&person)) {
                let entry = claims.entry((kind, target)).or_default();
                *entry = entry.saturating_add(amount);
                if let Some(board) = board.as_mut() {
                    board.prune(kind, target, &claims);
                }
            }
        }
    }

    /// Send `entity` to the first job in [`JOB_ORDER`] they can reach.
    fn take_next_job(
        &mut self,
        entity: EntityId,
        idle: Person,
        start: Cell,
        board: &JobBoard,
        claims: &Claims,
    ) -> bool {
        for step in JOB_ORDER {
            let kind = match step {
                JobStep::Kind(kind) => kind,
                JobStep::Repairs(_) => JobKind::Repair,
            };
            if !board.has(kind) {
                continue;
            }
            let Some(target) = self.pick_target(step, &idle, start, board, claims) else {
                continue;
            };
            let person = Person {
                state: match kind {
                    JobKind::Build => PersonState::ToConstructionStorage,
                    JobKind::Repair => PersonState::ToRepairStorage,
                    JobKind::Loot => PersonState::ToLoot,
                    JobKind::Haul => PersonState::ToSawmillPickup,
                    JobKind::Forest => PersonState::ToForest,
                    JobKind::Supply => PersonState::ToSupplyStorage,
                    JobKind::Craft => PersonState::ToWorkshop,
                    JobKind::Ammunition => PersonState::ToAmmunitionPickup,
                },
                target_entity: Some(target),
                ..idle
            };
            self.rebuild_person_movement(entity, person);
            if self.movements.get(entity_key(entity)).is_some() {
                self.people.insert(entity_key(entity), person);
                return true;
            }
        }
        false
    }

    fn pick_target(
        &self,
        step: JobStep,
        person: &Person,
        start: Cell,
        board: &JobBoard,
        claims: &Claims,
    ) -> Option<EntityId> {
        match step {
            // Sites are finished one after another, in placement order.
            JobStep::Kind(JobKind::Build) => {
                let (site, _) = board.targets(JobKind::Build).next()?;
                self.examine_candidate();
                self.nearest_storage_with_wood_for_site_among(site, start, &board.stocked_storage)?;
                Some(site)
            }
            JobStep::Kind(JobKind::Supply) => {
                let (workshop, _) = board.targets(JobKind::Supply).next()?;
                self.examine_candidate();
                self.nearest_storage_with_wood_for_site_among(
                    workshop,
                    start,
                    &board.stocked_storage,
                )?;
                Some(workshop)
            }
            JobStep::Kind(JobKind::Craft) => {
                self.examine_candidate();
                board
                    .targets(JobKind::Craft)
                    .next()
                    .map(|(workshop, _)| workshop)
            }
            // The emptiest magazine first, ties by the lowest entity id.
            JobStep::Kind(JobKind::Ammunition) => {
                self.nearest_stocked_workshop(start)?;
                board
                    .targets(JobKind::Ammunition)
                    .map(|(tower, _)| {
                        self.examine_candidate();
                        let coming = claimed(claims, JobKind::Ammunition, tower);
                        let stored = u32::from(self.ammunition_stock(tower).stored);
                        (stored.saturating_add(coming), tower)
                    })
                    .min()
                    .map(|(_, tower)| tower)
            }
            JobStep::Kind(JobKind::Repair) => None,
            JobStep::Repairs(priority) => self.pick_repair(priority, start, board),
            JobStep::Kind(JobKind::Loot) => board
                .targets(JobKind::Loot)
                .filter_map(|(drop, _)| {
                    self.examine_candidate();
                    let goals = self.loot_goal_cells(drop, None);
                    Some((self.path_distance_to_any(start, &goals, None)?, drop))
                })
                .min()
                .map(|(_, drop)| drop),
            // Highest unclaimed stock first, ties by the lowest entity id.
            JobStep::Kind(JobKind::Haul) => board
                .targets(JobKind::Haul)
                .map(|(sawmill, stored)| {
                    self.examine_candidate();
                    let free = stored.saturating_sub(claimed(claims, JobKind::Haul, sawmill));
                    (std::cmp::Reverse(free), sawmill)
                })
                .min()
                .map(|(_, sawmill)| sawmill),
            JobStep::Kind(JobKind::Forest) => self.pick_forest(person, start, board, claims),
        }
    }

    /// The most damaged reachable building of a priority, ties by the lowest
    /// entity id, as long as some store has wood for it.
    fn pick_repair(
        &self,
        priority: RepairPriority,
        start: Cell,
        board: &JobBoard,
    ) -> Option<EntityId> {
        let (_, building) = board
            .targets(JobKind::Repair)
            .filter(|(building, _)| self.repair_priority(*building) == priority)
            .map(|(building, _)| {
                self.examine_candidate();
                (self.health_permille(building), building)
            })
            .min()?;
        self.nearest_storage_with_wood_for_site_among(building, start, &board.stocked_storage)?;
        Some(building)
    }

    /// Spread people over stocked forests before doubling up on one. Among equally
    /// busy forests the shortest whole trip wins: to the forest and on to a
    /// sawmill with room.
    fn pick_forest(
        &self,
        person: &Person,
        start: Cell,
        board: &JobBoard,
        claims: &Claims,
    ) -> Option<EntityId> {
        self.nearest_sawmill_among(start, true, &board.sawmills_with_capacity)?;
        let batch = self.harvest_batch(person);
        board
            .targets(JobKind::Forest)
            .filter_map(|(forest, _)| {
                self.examine_candidate();
                let claimed_wood = claimed(claims, JobKind::Forest, forest);
                let goals = self.forest_goal_cells(forest, None);
                let distance = self.path_distance_to_any(start, &goals, None)?;
                let trip = distance.saturating_add(*board.forest_to_sawmill.get(&forest)?);
                let claimed_batches = claimed_wood.checked_div(batch).unwrap_or(0);
                Some((claimed_batches, claimed_wood, trip, forest))
            })
            .min()
            .map(|(_, _, _, forest)| forest)
    }

    /// Count one logistics candidate examination.
    pub(super) fn examine_candidate(&self) {
        self.count_work(|work| work.logistics_candidate_searches += 1);
    }

    /// One sweep over every place that can need or offer work. Each candidate is
    /// examined once, so the sweep costs `C` searches per tick regardless of how
    /// many people are idle.
    fn job_board(&self, claims: &Claims) -> JobBoard {
        let mut board = JobBoard::default();
        for site in self.construction_sites() {
            self.examine_candidate();
            board.post(
                JobKind::Build,
                site,
                self.construction_remaining(site),
                claims,
            );
        }
        for building in self.damaged_buildings() {
            self.examine_candidate();
            board.post(
                JobKind::Repair,
                building,
                self.repair_wood_needed(building),
                claims,
            );
        }
        for workshop in self.workshops() {
            self.examine_candidate();
            let wood = self.workshop_wood_needed(workshop);
            board.post(JobKind::Supply, workshop, wood, claims);
            let batches = u32::from(self.can_craft(workshop));
            board.post(JobKind::Craft, workshop, batches, claims);
        }
        for tower in self.ammunition_towers() {
            self.examine_candidate();
            let needed = u32::from(self.ammunition_needed(tower));
            board.post(JobKind::Ammunition, tower, needed, claims);
        }
        let mut storage_has_room = false;
        for entity in self.settlement_storage_ids() {
            self.examine_candidate();
            let Some(storage) = self.storage.get(entity_key(entity)) else {
                continue;
            };
            if storage.wood > 0 {
                board.stocked_storage.push(entity);
            }
            storage_has_room |= storage.wood < storage.wood_capacity;
        }
        // Loot waits where it lies until some storage can take it.
        if storage_has_room {
            for (key, cell) in self.loot.iter() {
                if !self.cell_is_secured(*cell) {
                    continue;
                }
                self.examine_candidate();
                let amount = self.storage.get(key).map_or(0, |storage| storage.wood);
                board.post(JobKind::Loot, key_entity(key), amount, claims);
            }
        }
        let mut sawmills = self
            .producers
            .keys()
            .map(key_entity)
            .filter(|sawmill| self.is_active(*sawmill))
            .collect::<Vec<_>>();
        sawmills.sort_unstable();
        for entity in sawmills {
            self.examine_candidate();
            let Some(storage) = self.storage.get(entity_key(entity)) else {
                continue;
            };
            if storage.wood < storage.wood_capacity {
                board.sawmills_with_capacity.push(entity);
            }
            board.post(JobKind::Haul, entity, storage.wood, claims);
        }
        if !board.sawmills_with_capacity.is_empty() {
            let sawmill_cells = board
                .sawmills_with_capacity
                .iter()
                .flat_map(|sawmill| self.storage_goal_cells(*sawmill, None))
                .collect::<Vec<_>>();
            for (key, building) in self.buildings.iter() {
                if building.kind == BuildingKind::Forest
                    && self.is_active_building(building)
                    && let Some(storage) = self.storage.get(key)
                {
                    self.examine_candidate();
                    let forest = key_entity(key);
                    let forest_cells = self.adjacent_walkable_cells(building.cell, None);
                    if let Some(time) =
                        self.distance_between_goal_sets(&forest_cells, &sawmill_cells)
                    {
                        board.forest_to_sawmill.insert(forest, time);
                        board.post(JobKind::Forest, forest, storage.wood, claims);
                    }
                }
            }
        }
        board
    }
}
