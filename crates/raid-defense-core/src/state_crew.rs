//! People with a standing duty: tower crews and expeditions.
//!
//! A duty takes a person out of the ordinary economy until the player ends it.
//! A crew member walks to the tower, stays inside through day and night, and only
//! counts once they are there. An explorer shelters with everyone else during a
//! raid and goes on afterwards.

use super::*;

impl GameState {
    /// People assigned to a tower, whether they have arrived or not, in
    /// ascending entity order.
    pub(super) fn crew_of(&self, tower: EntityId) -> Vec<EntityId> {
        let mut crew = self
            .people
            .iter()
            .filter(|(_, person)| person.duty == Some(Duty::Crew(tower)))
            .map(|(key, _)| key_entity(key))
            .collect::<Vec<_>>();
        crew.sort_unstable();
        crew
    }

    /// Crew members who are at their post.
    pub(super) fn crew_present(&self, tower: EntityId) -> u16 {
        let present = self
            .people
            .iter()
            .filter(|(_, person)| {
                person.duty == Some(Duty::Crew(tower)) && person.state == PersonState::AtPost
            })
            .count();
        u16::try_from(present).unwrap_or(u16::MAX)
    }

    pub(super) fn set_tower_crew(&mut self, cell: Cell, crew: u16) -> Result<Event, GameError> {
        let (tower, recruits) = self.check_set_tower_crew(cell, crew)?;
        for entity in &recruits {
            let Some(mut person) = self.people.get(entity_key(*entity)).copied() else {
                continue;
            };
            let start = self.person_cell(*entity);
            person.duty = Some(Duty::Crew(tower));
            self.send_to_post(*entity, &mut person, start);
            self.people.insert(entity_key(*entity), person);
        }
        if recruits.is_empty() {
            for entity in self.crew_of(tower).into_iter().skip(usize::from(crew)) {
                self.end_duty(entity);
            }
        }
        Ok(Event::TowerCrewSet {
            entity: tower,
            crew,
        })
    }

    /// Checks the order and names the people who would follow it.
    pub(super) fn check_set_tower_crew(
        &self,
        cell: Cell,
        crew: u16,
    ) -> Result<(EntityId, Vec<EntityId>), GameError> {
        if self.town_health() == 0 {
            return Err(GameError::GameOver);
        }
        if !self.cell_exists(cell) {
            return Err(GameError::OutOfBounds);
        }
        self.require_secured(cell)?;
        let tower = self.tower_entity_at(cell).ok_or(GameError::NoTower)?;
        let needed = self
            .towers
            .get(entity_key(tower))
            .map_or(0, |tower| self.rules.tower(tower.archetype).crew);
        if needed == 0 {
            return Err(GameError::NoCrewNeeded);
        }
        if crew > needed {
            return Err(GameError::CrewTooLarge);
        }
        // Nobody crosses the open field while raiders are on it.
        if self.is_night() {
            return Err(GameError::RaidRunning);
        }
        let missing = usize::from(crew).saturating_sub(self.crew_of(tower).len());
        let recruits = self.nearest_free_people(&self.storage_goal_cells(tower, None), missing);
        if recruits.len() < missing {
            return Err(GameError::NoFreeWorker);
        }
        Ok((tower, recruits))
    }

    /// The `count` nearest people who can take a duty: no other duty and empty
    /// hands. People without a job go first, ties by entity id.
    pub(super) fn nearest_free_people(&self, goals: &[Cell], count: usize) -> Vec<EntityId> {
        let mut free = self
            .people
            .iter()
            .filter(|(_, person)| person.duty.is_none() && person.cargo == 0)
            .filter_map(|(key, person)| {
                let entity = key_entity(key);
                self.examine_candidate();
                let busy = !matches!(
                    person.state,
                    PersonState::IdleAtTownHall | PersonState::Sheltered | PersonState::ToTownHall
                );
                let distance = self.path_distance_to_any(self.person_cell(entity), goals, None)?;
                Some((busy, distance, entity))
            })
            .collect::<Vec<_>>();
        free.sort_unstable();
        free.into_iter()
            .take(count)
            .map(|(_, _, entity)| entity)
            .collect()
    }

    fn post_of(&self, person: &Person) -> Option<EntityId> {
        match person.duty? {
            Duty::Crew(tower) => Some(tower),
            Duty::Explore(_) => None,
        }
    }

    pub(super) fn post_goal_cells(&self, person: &Person, extra_block: Option<Cell>) -> Vec<Cell> {
        if let Some(Duty::Explore(region)) = person.duty {
            return self.survey_goal_cells(region);
        }
        self.post_of(person)
            .map_or_else(Vec::new, |post| self.storage_goal_cells(post, extra_block))
    }

    pub(super) fn send_to_post(&mut self, entity: EntityId, person: &mut Person, start: Cell) {
        self.work_ticks.remove(entity_key(entity));
        person.state = PersonState::ToPost;
        person.target_entity = self.post_of(person);
        let goals = self.post_goal_cells(person, None);
        self.route_person_to_goals(entity, start, &goals);
    }

    /// Walk on towards the post, or go inside once it is reached.
    pub(super) fn advance_to_post(&mut self, entity: EntityId, person: &mut Person, reached: Cell) {
        let goals = self.post_goal_cells(person, None);
        if !goals.contains(&reached) {
            self.route_person_to_goals(entity, reached, &goals);
            return;
        }
        person.state = PersonState::AtPost;
        self.movements.remove(entity_key(entity));
        if let Some(building) = self
            .post_of(person)
            .and_then(|post| self.buildings.get(entity_key(post)))
        {
            let inside = Transform::at_cell(building.cell);
            self.transforms.insert(entity_key(entity), inside);
        }
    }

    /// Return a person to ordinary work.
    pub(super) fn end_duty(&mut self, entity: EntityId) {
        let Some(mut person) = self.people.get(entity_key(entity)).copied() else {
            return;
        };
        person.duty = None;
        let start = self.person_cell(entity);
        self.send_person_home(entity, &mut person, start);
        self.people.insert(entity_key(entity), person);
    }

    /// Crews stay at their post when everyone else takes shelter.
    pub(super) fn holds_post(person: &Person) -> bool {
        matches!(person.duty, Some(Duty::Crew(_)))
            && matches!(person.state, PersonState::ToPost | PersonState::AtPost)
    }

    /// Whether a tower has everyone it needs to fire.
    pub(super) fn is_crewed(&self, tower: EntityId, needed: u16) -> bool {
        needed == 0 || self.crew_present(tower) >= needed
    }
}
