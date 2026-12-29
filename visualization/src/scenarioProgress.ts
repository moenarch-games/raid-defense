// Which authored scenarios this browser has seen won, and what that opens. Only access to scenarios
// carries over from one run to the next; no wood, people or buildings ever do.

import { SCENARIOS } from "./scenarios";
import type { ScenarioOptions } from "./scenarioOptions";
import { storageAvailable } from "./replayStore";
import type { ObjectiveKind, SnapshotView } from "./simulationTypes";

const PROGRESS_KEY = "raid-defense:progress:v1";

/** Won scenarios by id, each with the kinds of optional goals reached in any of its runs. */
export type ScenarioProgress = Record<string, ObjectiveKind[]>;

export function readScenarioProgress(): ScenarioProgress {
  if (!storageAvailable()) return {};
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? "{}");
    if (typeof value !== "object" || value === null) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([id, goals]) => SCENARIOS.some((scenario) => scenario.id === id) && Array.isArray(goals),
      ),
    ) as ScenarioProgress;
  } catch {
    return {};
  }
}

/** Every scenario opens once the one before it is won. Without storage nothing can be locked. */
export function isUnlocked(id: string, progress: ScenarioProgress) {
  const index = SCENARIOS.findIndex((scenario) => scenario.id === id);
  if (index <= 0 || !storageAvailable()) return true;
  return id in progress || SCENARIOS[index - 1].id in progress;
}

/** The scenario that winning this one opened, or null when there is none or it is not won yet. */
export function openedBy(id: string, progress: ScenarioProgress) {
  if (!(id in progress)) return null;
  const index = SCENARIOS.findIndex((scenario) => scenario.id === id);
  return SCENARIOS[index + 1]?.id ?? null;
}

/** Where a returning player goes on: the first open scenario that is not won yet. */
export function nextScenarioId(progress: ScenarioProgress) {
  const next = SCENARIOS.find(({ id }) => !(id in progress) && isUnlocked(id, progress));
  return (next ?? SCENARIOS[0]).id;
}

/** Remember a victory. A scenario changed in the editor is not the authored one and opens nothing. */
export function recordVictory(scenario: ScenarioOptions, objectives: SnapshotView["objectives"]) {
  const authored = SCENARIOS.find(({ id }) => id === scenario.id);
  if (!storageAvailable() || !sameValue(scenario, authored)) return;
  const progress = readScenarioProgress();
  const reached = objectives
    .filter((objective) => objective.status === "achieved")
    .map((objective) => objective.kind);
  progress[scenario.id] = [...new Set([...(progress[scenario.id] ?? []), ...reached])];
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch (error) {
    console.warn("Unable to remember the won scenario", error);
  }
}

/** Whether two JSON values are equal, whatever the order of their fields. */
function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return a === b;
  const names = Object.keys(a);
  return (
    names.length === Object.keys(b).length &&
    names.every((name) =>
      sameValue((a as Record<string, unknown>)[name], (b as Record<string, unknown>)[name]),
    )
  );
}
