//! Stolen wood on its way out, and dropped wood on its way back.
//!
//! Wood is conserved through the whole loop: settlement storage, raider cargo,
//! a drop on the ground, worker cargo, settlement storage. It only leaves the
//! game when a loaded raider walks out of a gate.

use super::*;

impl GameState {
    /// Leave the wood of a killed raider where it died.
    pub(super) fn drop_raider_cargo(&mut self, raider: EntityId, report: &mut TickReport) {
        let key = entity_key(raider);
        let amount = self.raiders.get(key).map_or(0, |raider| raider.cargo_wood);
        let Some(cell) = self.transforms.get(key).copied().map(cell_for_transform) else {
            return;
        };
        if amount == 0 {
            return;
        }
        self.drop_wood(cell, amount);
        report.wood_dropped = report.wood_dropped.saturating_add(saturating_u16(amount));
    }

    /// Put wood on the ground. Drops on the same cell form one pile.
    pub(super) fn drop_wood(&mut self, cell: Cell, amount: u32) {
        let pile = self
            .loot
            .iter()
            .find_map(|(key, dropped)| (*dropped == cell).then_some(key));
        let key = pile.unwrap_or_else(|| {
            let key = entity_key(self.allocate_entity());
            self.loot.insert(key, cell);
            self.transforms.insert(key, Transform::at_cell(cell));
            key
        });
        let wood = self
            .storage
            .get(key)
            .map_or(0, |storage| storage.wood)
            .saturating_add(amount);
        self.storage.insert(
            key,
            ResourceStorage {
                wood,
                wood_capacity: wood,
            },
        );
    }

    /// Take up to `capacity` wood from a drop, which disappears once empty.
    pub(super) fn take_loot(&mut self, drop: EntityId, capacity: u16) -> u16 {
        let key = entity_key(drop);
        if self.loot.get(key).is_none() {
            return 0;
        }
        let taken = self.take_wood_at(drop, u32::from(capacity));
        if self
            .storage
            .get(key)
            .is_none_or(|storage| storage.wood == 0)
        {
            self.loot.remove(key);
            self.storage.remove(key);
            self.transforms.remove(key);
            self.alive.remove(key);
        }
        saturating_u16(taken)
    }

    /// Where a worker stands to pick up a drop: on it, or next to it when a
    /// building has been placed over it since.
    pub(super) fn loot_goal_cells(&self, drop: EntityId, extra_block: Option<Cell>) -> Vec<Cell> {
        let Some(cell) = self.loot.get(entity_key(drop)).copied() else {
            return Vec::new();
        };
        if self.path_cell_blocked(cell, extra_block) {
            self.adjacent_walkable_cells(cell, extra_block)
        } else {
            vec![cell]
        }
    }

    /// The gate a loaded raider reaches first, ties in edge order.
    pub(super) fn nearest_exit(&self, start: Cell) -> Edge {
        Edge::ALL
            .into_iter()
            .filter_map(|edge| {
                let distance = self.with_distance_field(&[edge.spawn_cell()], None, |field| {
                    field?.distance(start)
                })?;
                Some((distance, edge_code(edge), edge))
            })
            .min_by_key(|(distance, code, _)| (*distance, *code))
            .map_or(Edge::North, |(_, _, edge)| edge)
    }
}
