import { useTranslation } from "@moritzbrantner/i18n/react";
import { useState } from "react";
import {
  ARMOR_CLASSES,
  RAIDER_ARCHETYPES,
  TOWER_ARCHETYPES,
  type ArmorClass,
  type RaiderArchetype,
  type RaiderRules,
  type ScenarioOptions,
  type ScenarioTowerRules,
  type ScenarioWave,
  type TowerArchetypeRules,
  type TowerLevelRules,
  type WaveGroup,
} from "./scenarioOptions";
import { ScenarioWorldEditor } from "./ScenarioWorldEditor";
import "./ScenarioEditor.css";

type EditorSection = "waves" | "units" | "towers" | "world";
type TowerKind = (typeof TOWER_ARCHETYPES)[number];

type ScenarioEditorProps = {
  scenario: ScenarioOptions;
  onChange: (scenario: ScenarioOptions) => void;
  hasSave: boolean;
};

function clampInteger(value: string, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function replaceAt<T>(values: T[], index: number, value: T) {
  return values.map((current, currentIndex) => (currentIndex === index ? value : current));
}

function scenarioSectionFromUrl(): EditorSection {
  const value = new URLSearchParams(window.location.search).get("scenarioView");
  return value === "units" || value === "towers" || value === "world" ? value : "waves";
}

function NumberField({
  label,
  value,
  min = 0,
  max = 0xffff,
  onChange,
  testId,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  testId?: string;
}) {
  return (
    <label className="scenario-number-field">
      <span>{label}</span>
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

function UnitEditor({
  name,
  value,
  onChange,
  testId,
}: {
  name: string;
  value: RaiderRules;
  onChange: (value: RaiderRules) => void;
  testId: string;
}) {
  const { t } = useTranslation();
  const update = <K extends keyof RaiderRules>(key: K, next: RaiderRules[K]) =>
    onChange({ ...value, [key]: next });

  return (
    <section className="scenario-rule-section" data-testid={testId}>
      <header>
        <h3>{name}</h3>
        <p>{t("editor.unit.description")}</p>
      </header>
      <div className="scenario-field-grid">
        <label className="scenario-number-field">
          <span>{t("editor.unit.armor")}</span>
          <select
            value={value.armor}
            onChange={(event) => update("armor", event.target.value as ArmorClass)}
          >
            {ARMOR_CLASSES.map((armor) => (
              <option key={armor} value={armor}>
                {t(`play.armor.${armor}`)}
              </option>
            ))}
          </select>
        </label>
        <NumberField label={t("editor.unit.health")} value={value.health} min={1} onChange={(next) => update("health", next)} />
        <NumberField label={t("editor.unit.damage")} value={value.damage} min={1} onChange={(next) => update("damage", next)} />
        <NumberField
          label={t("editor.unit.speed")}
          value={value.speed_milli}
          min={1}
          onChange={(next) => update("speed_milli", next)}
        />
        <NumberField
          label={t("editor.unit.woodStolen")}
          value={value.wood_steal}
          min={1}
          max={0xffff_ffff}
          onChange={(next) => update("wood_steal", next)}
        />
      </div>
    </section>
  );
}

function TowerLevelEditor({
  level,
  value,
  onChange,
}: {
  level: number;
  value: TowerLevelRules;
  onChange: (value: TowerLevelRules) => void;
}) {
  const { t } = useTranslation();
  const update = <K extends keyof TowerLevelRules>(key: K, next: TowerLevelRules[K]) =>
    onChange({ ...value, [key]: next });

  return (
    <fieldset className="tower-level-editor">
      <legend>{t("editor.tower.level", { level })}</legend>
      <div className="scenario-field-grid">
        <NumberField label={t("editor.tower.damage")} value={value.damage} onChange={(next) => update("damage", next)} />
        <NumberField
          label={t("editor.tower.range")}
          value={value.range_milli}
          max={0x7fff_ffff}
          onChange={(next) => update("range_milli", next)}
        />
        <NumberField
          label={t("editor.tower.cooldown")}
          value={value.cooldown_ticks}
          max={0xff}
          onChange={(next) => update("cooldown_ticks", next)}
        />
        <NumberField
          label={t("editor.tower.projectileSpeed")}
          value={value.projectile_speed_milli}
          onChange={(next) => update("projectile_speed_milli", next)}
        />
        <label className="scenario-number-field">
          <span>{t("editor.tower.upgradeCost")}</span>
          <input
            type="number"
            min={0}
            max={0xffff_ffff}
            step={1}
            placeholder={t("editor.tower.finalLevel")}
            value={value.upgrade_cost ?? ""}
            onChange={(event) =>
              update(
                "upgrade_cost",
                event.target.value === ""
                  ? null
                  : clampInteger(event.target.value, value.upgrade_cost ?? 0, 0, 0xffff_ffff),
              )
            }
          />
        </label>
      </div>
    </fieldset>
  );
}

function TowerEditor({
  name,
  value,
  onChange,
}: {
  name: string;
  value: TowerArchetypeRules;
  onChange: (value: TowerArchetypeRules) => void;
}) {
  const { t } = useTranslation();

  function updateLevel(index: number, level: TowerLevelRules) {
    const levels = value.levels.map((current, currentIndex) =>
      currentIndex === index ? level : current,
    ) as TowerArchetypeRules["levels"];
    onChange({ ...value, levels });
  }

  return (
    <section className="scenario-rule-section">
      <header>
        <h3>{name}</h3>
        <p>{t("editor.tower.description")}</p>
      </header>
      <div className="scenario-field-grid">
        <NumberField
          label={t("editor.tower.buildCost")}
          value={value.build_cost}
          max={0xffff_ffff}
          onChange={(build_cost) => onChange({ ...value, build_cost })}
        />
        <NumberField
          label={t("editor.tower.ammunition")}
          value={value.ammunition_capacity}
          onChange={(ammunition_capacity) => onChange({ ...value, ammunition_capacity })}
        />
        <NumberField
          label={t("editor.tower.crew")}
          value={value.crew}
          onChange={(crew) => onChange({ ...value, crew })}
        />
        <NumberField
          label={t("editor.tower.splash")}
          value={value.splash_radius_milli}
          max={0x7fff_ffff}
          onChange={(splash_radius_milli) => onChange({ ...value, splash_radius_milli })}
        />
        <NumberField
          label={t("editor.tower.unlock")}
          value={value.unlock_completed_waves}
          onChange={(unlock_completed_waves) => onChange({ ...value, unlock_completed_waves })}
        />
        {ARMOR_CLASSES.map((armor) => (
          <NumberField
            key={armor}
            label={t(`editor.tower.against.${armor}`)}
            value={value.effectiveness[`${armor}_percent`]}
            min={1}
            onChange={(percent) =>
              onChange({
                ...value,
                effectiveness: { ...value.effectiveness, [`${armor}_percent`]: percent },
              })
            }
          />
        ))}
      </div>
      <div className="tower-levels">
        {value.levels.map((level, index) => (
          <TowerLevelEditor key={index} level={index + 1} value={level} onChange={(next) => updateLevel(index, next)} />
        ))}
      </div>
    </section>
  );
}

export function ScenarioEditor({ scenario, onChange, hasSave }: ScenarioEditorProps) {
  const { t } = useTranslation();
  const [section, setSection] = useState<EditorSection>(() => scenarioSectionFromUrl());
  const [selectedWave, setSelectedWave] = useState(0);
  const [towerKind, setTowerKind] = useState<TowerKind>("arrow");

  function chooseSection(next: EditorSection) {
    const url = new URL(window.location.href);
    url.searchParams.set("scenarioView", next);
    window.history.replaceState({}, "", url);
    setSection(next);
  }

  function updateWave(index: number, wave: ScenarioWave) {
    onChange({ ...scenario, waves: replaceAt(scenario.waves, index, wave) });
  }

  function addWave() {
    if (scenario.waves.length >= 64) return;
    const source = scenario.waves.at(-1) ?? { groups: [{ archetype: "basic" as const, count: 1 }] };
    const wave = { groups: source.groups.map((group) => ({ ...group })) };
    const waves = [...scenario.waves, wave];
    onChange({ ...scenario, waves });
    setSelectedWave(waves.length - 1);
  }

  function duplicateWave() {
    if (scenario.waves.length >= 64) return;
    const source = scenario.waves[selectedWave];
    if (!source) return;
    const wave = { groups: source.groups.map((group) => ({ ...group })) };
    const waves = [
      ...scenario.waves.slice(0, selectedWave + 1),
      wave,
      ...scenario.waves.slice(selectedWave + 1),
    ];
    onChange({ ...scenario, waves });
    setSelectedWave(selectedWave + 1);
  }

  function removeWave() {
    if (scenario.waves.length <= 1) return;
    const waves = scenario.waves.filter((_, index) => index !== selectedWave);
    onChange({ ...scenario, waves });
    setSelectedWave(Math.min(selectedWave, waves.length - 1));
  }

  function updateGroup(groupIndex: number, group: WaveGroup) {
    const wave = scenario.waves[selectedWave];
    if (!wave) return;
    updateWave(selectedWave, { ...wave, groups: replaceAt(wave.groups, groupIndex, group) });
  }

  function addGroup() {
    const wave = scenario.waves[selectedWave];
    if (!wave || wave.groups.length >= 8) return;
    updateWave(selectedWave, {
      ...wave,
      groups: [...wave.groups, { archetype: "basic", count: 1 }],
    });
  }

  function removeGroup(groupIndex: number) {
    const wave = scenario.waves[selectedWave];
    if (!wave || wave.groups.length <= 1) return;
    updateWave(selectedWave, {
      ...wave,
      groups: wave.groups.filter((_, index) => index !== groupIndex),
    });
  }

  function updateUnit(archetype: RaiderArchetype, value: RaiderRules) {
    onChange({
      ...scenario,
      raiders: { ...scenario.raiders, [archetype]: value },
    });
  }

  function updateTower(kind: TowerKind, value: TowerArchetypeRules) {
    onChange({
      ...scenario,
      towers: { ...scenario.towers, [kind]: value },
    });
  }

  function updateTowerCatalog<K extends keyof ScenarioTowerRules>(key: K, value: ScenarioTowerRules[K]) {
    onChange({ ...scenario, towers: { ...scenario.towers, [key]: value } });
  }

  const wave = scenario.waves[selectedWave] ?? scenario.waves[0];

  return (
    <div className="scenario-editor" data-testid="scenario-editor">
      <p className="menu-copy">{t("editor.intro")}</p>

      <nav className="scenario-editor-tabs" aria-label={t("editor.tabs.label")}>
        {(["waves", "units", "towers", "world"] as const).map((item) => (
          <button
            key={item}
            type="button"
            className={section === item ? "active" : ""}
            onClick={() => chooseSection(item)}
            data-testid={`scenario-${item}-tab`}
          >
            {t(`editor.tabs.${item}`)}
          </button>
        ))}
      </nav>

      {section === "waves" && wave ? (
        <div className="wave-editor" data-testid="scenario-wave-editor">
          <aside className="wave-list" aria-label={t("editor.wave.list")}>
            {scenario.waves.map((configuredWave, index) => (
              <button
                key={index}
                type="button"
                className={selectedWave === index ? "active" : ""}
                onClick={() => setSelectedWave(index)}
                data-testid={`scenario-wave-${index + 1}`}
              >
                <strong>{t("editor.wave.name", { number: index + 1 })}</strong>
                <span>
                  {t("editor.wave.raiders", {
                    count: configuredWave.groups.reduce((total, group) => total + group.count, 0),
                  })}
                </span>
              </button>
            ))}
            <button type="button" className="wave-add" onClick={addWave} disabled={scenario.waves.length >= 64}>
              {t("editor.actions.addWave")}
            </button>
          </aside>

          <section className="wave-detail" aria-labelledby="selected-wave-title">
            <header>
              <div>
                <span className="scenario-eyebrow">{t("editor.wave.raidersInWave")}</span>
                <h3 id="selected-wave-title">{t("editor.wave.name", { number: selectedWave + 1 })}</h3>
              </div>
              <div className="wave-actions">
                <button type="button" onClick={duplicateWave} disabled={scenario.waves.length >= 64}>
                  {t("editor.actions.duplicate")}
                </button>
                <button type="button" onClick={removeWave} disabled={scenario.waves.length <= 1}>
                  {t("editor.actions.remove")}
                </button>
              </div>
            </header>

            <div className="wave-groups">
              {wave.groups.map((group, index) => (
                <div className="wave-group-row" key={index}>
                  <label>
                    <span>{t("editor.wave.type")}</span>
                    <select
                      value={group.archetype}
                      onChange={(event) =>
                        updateGroup(index, { ...group, archetype: event.target.value as RaiderArchetype })
                      }
                      data-testid={`scenario-wave-group-type-${index}`}
                    >
                      {RAIDER_ARCHETYPES.map((archetype) => (
                        <option key={archetype} value={archetype}>
                          {t(`play.raider.${archetype}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <NumberField
                    label={t("editor.wave.count")}
                    value={group.count}
                    min={1}
                    onChange={(count) => updateGroup(index, { ...group, count })}
                    testId={`scenario-wave-group-count-${index}`}
                  />
                  <button
                    type="button"
                    className="row-remove"
                    onClick={() => removeGroup(index)}
                    disabled={wave.groups.length <= 1}
                    aria-label={t("editor.actions.removeGroup", { number: index + 1 })}
                  >
                    {t("editor.actions.remove")}
                  </button>
                </div>
              ))}
            </div>
            <button type="button" className="scenario-inline-button" onClick={addGroup} disabled={wave.groups.length >= 8}>
              {t("editor.actions.addGroup")}
            </button>
          </section>
        </div>
      ) : null}

      {section === "units" ? (
        <div className="scenario-rule-stack" data-testid="scenario-unit-editor">
          {RAIDER_ARCHETYPES.map((archetype) => (
            <UnitEditor
              key={archetype}
              name={t(`play.raider.${archetype}`)}
              value={scenario.raiders[archetype]}
              onChange={(value) => updateUnit(archetype, value)}
              testId={`scenario-unit-${archetype}`}
            />
          ))}
        </div>
      ) : null}

      {section === "towers" ? (
        <div data-testid="scenario-tower-editor">
          <section className="scenario-rule-section tower-global-rules">
            <header>
              <h3>{t("editor.tower.rules")}</h3>
              <p>{t("editor.tower.rulesDescription")}</p>
            </header>
            <div className="scenario-field-grid">
              <NumberField
                label={t("editor.tower.maxHealth")}
                value={scenario.towers.max_health}
                min={1}
                onChange={(value) => updateTowerCatalog("max_health", value)}
              />
              <NumberField
                label={t("editor.tower.maxLevel")}
                value={scenario.towers.max_level}
                min={1}
                max={3}
                onChange={(value) => updateTowerCatalog("max_level", value)}
              />
            </div>
          </section>
          <div className="tower-kind-tabs" role="group" aria-label={t("editor.tower.kinds")}>
            {TOWER_ARCHETYPES.map((archetype) => (
              <button
                key={archetype}
                type="button"
                className={towerKind === archetype ? "active" : ""}
                onClick={() => setTowerKind(archetype)}
              >
                {t(`play.building.${archetype}.name`)}
              </button>
            ))}
          </div>
          <TowerEditor
            name={t(`play.building.${towerKind}.name`)}
            value={scenario.towers[towerKind]}
            onChange={(value) => updateTower(towerKind, value)}
          />
        </div>
      ) : null}

      {section === "world" ? <ScenarioWorldEditor scenario={scenario} onChange={onChange} /> : null}

      {hasSave ? (
        <p className="scenario-note">{t("editor.saveNote")}</p>
      ) : null}
    </div>
  );
}
