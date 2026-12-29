// The authored scenarios, in the order in which they are offered. Each one is a complete
// `ScenarioOptions` document that the Rust core validates; the tests of the WASM crate
// check every file here and that the first one equals the standard rules. A new scenario is one
// more file, its entry below, and its texts under `play.scenario`.

import type { ScenarioOptions } from "../scenarioOptions";
import firstSettlement from "./first-settlement.json" with { type: "json" };
import ironWarband from "./iron-warband.json" with { type: "json" };
import theFrontier from "./the-frontier.json" with { type: "json" };
import theHorde from "./the-horde.json" with { type: "json" };
import thePass from "./the-pass.json" with { type: "json" };

export const SCENARIOS = [
  firstSettlement,
  thePass,
  ironWarband,
  theHorde,
  theFrontier,
] as unknown as (ScenarioOptions & {
  id: string;
})[];

export const STANDARD_SCENARIO = SCENARIOS[0] as ScenarioOptions & { id: string };

export function createScenarioOptions(id: string): ScenarioOptions {
  const scenario = SCENARIOS.find((candidate) => candidate.id === id) ?? STANDARD_SCENARIO;
  return JSON.parse(JSON.stringify(scenario)) as ScenarioOptions;
}
