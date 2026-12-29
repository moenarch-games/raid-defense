//! What a run is about: winning the scenario, its optional objectives, and going
//! on with endless raids afterwards.
//!
//! Winning needs only one thing, the Town Hall standing after the last raid.
//! Objectives never decide that. What was achieved is settled at the moment of
//! victory, and nothing in the endless raids that follow can take it back.

use super::*;

impl GameState {
    /// Whether the last raid of the scenario has been held off. Generated games
    /// without a written wave plan have no last raid.
    #[must_use]
    pub fn is_won(&self) -> bool {
        self.settled_objectives.is_some()
    }

    #[must_use]
    pub const fn is_endless(&self) -> bool {
        self.endless
    }

    /// Raids in the scenario, or zero when they go on without end.
    #[must_use]
    pub const fn scenario_wave_count(&self) -> u32 {
        self.rules.raids.wave_plan.wave_count as u32
    }

    pub(super) fn continue_endless(&mut self) -> Result<Event, GameError> {
        self.check_continue_endless()?;
        self.endless = true;
        self.day_ticks_remaining = self.rules.cycle.day_length_ticks;
        Ok(Event::EndlessStarted {
            after_wave: self.completed_waves,
        })
    }

    pub(super) fn check_continue_endless(&self) -> Result<(), GameError> {
        if self.town_health() == 0 {
            return Err(GameError::GameOver);
        }
        if !self.is_won() || self.endless {
            return Err(GameError::NothingToContinue);
        }
        Ok(())
    }

    /// How many raids past the end of the scenario a wave is.
    fn endless_step(&self, wave_number: u32) -> u32 {
        wave_number.saturating_sub(self.scenario_wave_count())
    }

    /// The last written wave, larger with every raid past the end.
    pub(super) fn endless_wave(&self, wave_number: u32) -> Option<WaveRules> {
        if !self.endless {
            return None;
        }
        let mut wave = self
            .rules
            .raids
            .wave_plan
            .wave(self.scenario_wave_count())?;
        let percent = 100_u32.saturating_add(
            self.endless_step(wave_number)
                .saturating_mul(u32::from(self.rules.raids.endless.count_growth_percent)),
        );
        for group in &mut wave.groups[..usize::from(wave.group_count)] {
            let count = u32::from(group.count).saturating_mul(percent) / 100;
            // The whole wave has to fit the spawn schedule's counter.
            group.count = saturating_u16(count).min(u16::MAX / MAX_WAVE_GROUPS as u16);
        }
        Some(wave)
    }

    /// Health of a raider of the current wave, tougher in endless raids.
    pub(super) fn endless_health(&self, health: u16) -> u16 {
        let percent = 100_u32.saturating_add(
            self.endless_step(self.wave)
                .saturating_mul(u32::from(self.rules.raids.endless.health_growth_percent)),
        );
        saturating_u16(u32::from(health).saturating_mul(percent) / 100)
    }

    /// Follow what the objectives depend on. Runs at the end of every step until
    /// the scenario is won.
    pub(super) fn track_objectives(&mut self, report: &TickReport) {
        if self.is_won() {
            return;
        }
        self.wood_lost = self
            .wood_lost
            .saturating_add(u32::from(report.wood_escaped));
        self.most_wood = self.most_wood.max(self.wood());
        self.lowest_town_health = self.lowest_town_health.min(self.town_health());
        let count = self.scenario_wave_count();
        if count > 0 && self.completed_waves >= count && self.town_health() > 0 {
            let mut achieved = [false; MAX_OBJECTIVES];
            for (slot, objective) in achieved.iter_mut().zip(self.objectives()) {
                *slot = objective.status != ObjectiveStatus::Failed
                    && objective.kind.is_met(objective.progress);
            }
            self.settled_objectives = Some(achieved);
        }
    }

    /// The scenario's optional objectives and how they stand.
    #[must_use]
    pub fn objectives(&self) -> Vec<ObjectiveSnapshot> {
        let rules = self.rules.objectives;
        rules.objectives[..usize::from(rules.objective_count)]
            .iter()
            .enumerate()
            .map(|(index, kind)| {
                let progress = self.objective_progress(*kind);
                let status = match self.settled_objectives {
                    Some(achieved) if achieved[index] => ObjectiveStatus::Achieved,
                    Some(_) => ObjectiveStatus::Failed,
                    None if kind.is_limit() && !kind.is_met(progress) => ObjectiveStatus::Failed,
                    None if kind.is_lasting() && kind.is_met(progress) => ObjectiveStatus::Achieved,
                    None => ObjectiveStatus::Open,
                };
                ObjectiveSnapshot {
                    kind: *kind,
                    progress,
                    status,
                }
            })
            .collect()
    }

    fn objective_progress(&self, kind: ObjectiveRules) -> u32 {
        match kind {
            ObjectiveRules::StoreWood { .. } => self.most_wood,
            ObjectiveRules::LoseAtMost { .. } => self.wood_lost,
            ObjectiveRules::KeepTownHall { .. } => {
                u32::from(self.lowest_town_health) * 100
                    / u32::from(self.rules.buildings.town_hall.max_health.max(1))
            }
            ObjectiveRules::HoldRegions { .. } => {
                let held = self
                    .regions
                    .iter()
                    .filter(|region| region.status == RegionStatus::Claimed)
                    .count();
                u32::try_from(held).unwrap_or(u32::MAX)
            }
        }
    }
}
