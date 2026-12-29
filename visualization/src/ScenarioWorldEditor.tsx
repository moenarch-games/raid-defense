import { useTranslation } from "@moritzbrantner/i18n/react";
import {
  BUILDABLES,
  type Buildable,
  type ScenarioOptions,
  type ScenarioWorldRules,
} from "./scenarioOptions";
import "./ScenarioWorldEditor.css";

type ScenarioWorldEditorProps = {
  scenario: ScenarioOptions;
  onChange: (scenario: ScenarioOptions) => void;
};

function clampInteger(value: string, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function NumberField({
  name,
  value,
  min = 0,
  max = 0xffff,
  onChange,
  testId,
}: {
  /** Key of the field below `editor.world`. */
  name: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  testId: string;
}) {
  const { t } = useTranslation();
  return (
    <label className="world-number-field">
      <span>
        <strong>{t(`editor.world.${name}.label`)}</strong>
        <small>{t(`editor.world.${name}.text`)}</small>
      </span>
      <input
        type="number"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(event) => onChange(clampInteger(event.target.value, value, min, max))}
        data-testid={testId}
      />
    </label>
  );
}

function ToggleField({
  name,
  checked,
  onChange,
  testId,
}: {
  /** Key of the field below `editor.world`. */
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  testId: string;
}) {
  const { t } = useTranslation();
  return (
    <label className="world-toggle-field">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        data-testid={testId}
      />
      <span>
        <strong>{t(`editor.world.${name}.label`)}</strong>
        <small>{t(`editor.world.${name}.text`)}</small>
      </span>
    </label>
  );
}

export function ScenarioWorldEditor({ scenario, onChange }: ScenarioWorldEditorProps) {
  const { t } = useTranslation();
  const world = scenario.world;

  function update<K extends keyof ScenarioWorldRules>(key: K, value: ScenarioWorldRules[K]) {
    onChange({
      ...scenario,
      world: {
        ...world,
        [key]: value,
      },
    });
  }

  function toggleBuildable(buildable: Buildable, allowed: boolean) {
    const roster = BUILDABLES.filter((candidate) =>
      candidate === buildable ? allowed : scenario.roster.includes(candidate),
    );
    if (roster.length > 0) onChange({ ...scenario, roster });
  }

  return (
    <div className="scenario-world-rule-stack" data-testid="scenario-world-editor">
      <section className="scenario-rule-section">
        <header>
          <div>
            <h3>{t("editor.world.roster.label")}</h3>
            <p>{t("editor.world.roster.text")}</p>
          </div>
        </header>
        <div className="world-toggle-grid">
          {BUILDABLES.map((buildable) => (
            <label key={buildable} className="world-toggle-field">
              <input
                type="checkbox"
                checked={scenario.roster.includes(buildable)}
                onChange={(event) => toggleBuildable(buildable, event.target.checked)}
                data-testid={`scenario-roster-${buildable}`}
              />
              <span>
                <strong>{t(`play.building.${buildable}.name`)}</strong>
                <small>{t(`play.building.${buildable}.purpose`)}</small>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="scenario-rule-section">
        <header>
          <div>
            <h3>{t("editor.world.start.label")}</h3>
            <p>{t("editor.world.start.text")}</p>
          </div>
        </header>
        <div className="world-field-grid">
          <NumberField
            name="startingWood"
            value={world.starting_wood}
            max={500}
            onChange={(value) => update("starting_wood", value)}
            testId="scenario-starting-wood"
          />
          <NumberField
            name="startingPeople"
            value={world.starting_people}
            min={1}
            onChange={(value) => update("starting_people", value)}
            testId="scenario-starting-people"
          />
          <NumberField
            name="houseUnlock"
            value={world.house_unlock_completed_waves}
            onChange={(value) => update("house_unlock_completed_waves", value)}
            testId="scenario-house-unlock"
          />
          <NumberField
            name="forestTiles"
            value={world.forest_tile_count}
            min={1}
            max={0xffff}
            onChange={(value) => update("forest_tile_count", value)}
            testId="scenario-forest-tile-count"
          />
          <NumberField
            name="forestWood"
            value={world.forest_tile_wood}
            min={1}
            max={0xffff_ffff}
            onChange={(value) => update("forest_tile_wood", value)}
            testId="scenario-forest-tile-wood"
          />
        </div>
      </section>

      <section className="scenario-rule-section">
        <header>
          <div>
            <h3>{t("editor.world.regrowth.label")}</h3>
            <p>{t("editor.world.regrowth.text")}</p>
          </div>
        </header>
        <div className="world-field-grid">
          <NumberField
            name="regrowthAmount"
            value={world.forest_regrowth_amount}
            min={1}
            onChange={(value) => update("forest_regrowth_amount", value)}
            testId="scenario-forest-regrowth-amount"
          />
          <NumberField
            name="regrowthInterval"
            value={world.forest_regrowth_interval_ticks}
            min={1}
            onChange={(value) => update("forest_regrowth_interval_ticks", value)}
            testId="scenario-forest-regrowth-interval"
          />
        </div>
      </section>

      <section className="scenario-rule-section">
        <header>
          <div>
            <h3>{t("editor.world.sawmill.label")}</h3>
            <p>{t("editor.world.sawmill.text")}</p>
          </div>
        </header>
        <div className="world-field-grid">
          <NumberField
            name="sawmillOutput"
            value={world.sawmill_output}
            min={1}
            onChange={(value) => update("sawmill_output", value)}
            testId="scenario-sawmill-output"
          />
          <NumberField
            name="sawmillInterval"
            value={world.sawmill_interval_ticks}
            min={1}
            onChange={(value) => update("sawmill_interval_ticks", value)}
            testId="scenario-sawmill-interval"
          />
          <NumberField
            name="sawmillCapacity"
            value={world.sawmill_local_wood_capacity}
            min={1}
            max={0xffff_ffff}
            onChange={(value) => update("sawmill_local_wood_capacity", value)}
            testId="scenario-sawmill-capacity"
          />
        </div>
      </section>

      <section className="scenario-rule-section">
        <header>
          <div>
            <h3>{t("editor.world.cycle.label")}</h3>
            <p>{t("editor.world.cycle.text")}</p>
          </div>
        </header>
        <div className="world-field-grid">
          <NumberField
            name="dayLength"
            value={world.day_length_ticks}
            min={1}
            onChange={(value) => update("day_length_ticks", value)}
            testId="scenario-day-length-ticks"
          />
          <NumberField
            name="rally"
            value={world.raid_rally_ticks}
            min={1}
            onChange={(value) => update("raid_rally_ticks", value)}
            testId="scenario-raid-rally-ticks"
          />
          <NumberField
            name="spawnInterval"
            value={world.raid_spawn_interval_ticks}
            min={1}
            onChange={(value) => update("raid_spawn_interval_ticks", value)}
            testId="scenario-raid-spawn-interval"
          />
        </div>
        <div className="world-toggle-grid">
          <ToggleField
            name="automaticRaids"
            checked={world.automatic_raids}
            onChange={(value) => update("automatic_raids", value)}
            testId="scenario-automatic-raids"
          />
          <ToggleField
            name="pauseEconomy"
            checked={world.pause_economy_during_raids}
            onChange={(value) => update("pause_economy_during_raids", value)}
            testId="scenario-pause-economy"
          />
        </div>
      </section>
    </div>
  );
}
