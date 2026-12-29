import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createScenarioOptions, SCENARIOS } from "../src/scenarios";
import {
  isUnlocked,
  nextScenarioId,
  openedBy,
  readScenarioProgress,
  recordVictory,
} from "../src/scenarioProgress";

const [first, second, third] = SCENARIOS.map(({ id }) => id);
const last = SCENARIOS.at(-1)?.id as string;

describe("scenario progress", () => {
  const stored = new Map<string, string>();
  const globals = globalThis as { window?: unknown };

  beforeEach(() => {
    stored.clear();
    globals.window = {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
      },
    };
  });
  afterEach(() => {
    delete globals.window;
  });

  test("a new player has the first scenario; each victory opens the next one", () => {
    const fresh = readScenarioProgress();
    expect([first, second, third].map((id) => isUnlocked(id, fresh))).toEqual([true, false, false]);
    expect(nextScenarioId(fresh)).toBe(first);
    expect(openedBy(first, fresh)).toBeNull();

    recordVictory(createScenarioOptions(first), [
      { kind: "lose_at_most", target: 150, progress: 20, status: "achieved" },
      { kind: "keep_town_hall", target: 100, progress: 80, status: "failed" },
    ]);
    const progress = readScenarioProgress();
    expect(progress).toEqual({ [first]: ["lose_at_most"] });
    expect([first, second, third].map((id) => isUnlocked(id, progress))).toEqual([true, true, false]);
    expect(nextScenarioId(progress)).toBe(second);
    expect(openedBy(first, progress)).toBe(second);
    expect(openedBy(last, { [last]: [] })).toBeNull();
  });

  test("goals reached in different runs add up", () => {
    for (const kind of ["lose_at_most", "keep_town_hall", "lose_at_most"] as const) {
      recordVictory(createScenarioOptions(first), [{ kind, target: 1, progress: 1, status: "achieved" }]);
    }
    expect(readScenarioProgress()).toEqual({ [first]: ["lose_at_most", "keep_town_hall"] });
  });

  test("a scenario changed in the editor opens nothing", () => {
    const easy = createScenarioOptions(first);
    easy.waves = easy.waves.slice(0, 1);
    recordVictory(easy, []);
    expect(readScenarioProgress()).toEqual({});
  });

  test("damaged or foreign progress is ignored", () => {
    for (const text of ["{", "null", '"won"', '{"unknown":[]}', `{"${first}":true}`]) {
      stored.set("raid-defense:progress:v1", text);
      expect(readScenarioProgress()).toEqual({});
    }
  });

  test("without storage every scenario is open", () => {
    delete globals.window;
    expect(isUnlocked(last, readScenarioProgress())).toBe(true);
  });
});
