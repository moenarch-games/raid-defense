import { useTranslation } from "@moritzbrantner/i18n/react";
import { isUnlocked, type ScenarioProgress } from "./scenarioProgress";
import { scenarioPicture } from "./game/pictures";
import { SCENARIOS } from "./scenarios";

/** Chooses the authored scenario for the next new game. */
export function ScenarioPicker({
  selected,
  progress,
  onSelect,
}: {
  selected: string;
  progress: ScenarioProgress;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="scenario-picker" data-testid="scenario-picker">
      <legend>{t("play.scenario.choose")}</legend>
      {SCENARIOS.map(({ id, objectives }, index) => {
        const unlocked = isUnlocked(id, progress);
        const reached = progress[id];
        return (
          <label key={id} className={unlocked ? (id === selected ? "selected" : "") : "locked"}>
            <input
              type="radio"
              name="scenario"
              value={id}
              checked={id === selected}
              disabled={!unlocked}
              onChange={() => onSelect(id)}
              data-testid={`scenario-${id}`}
            />
            <img src={scenarioPicture(id)} alt="" width={640} height={320} decoding="async" loading="lazy" />
            <span>
              <strong>{t(`play.scenario.${id}.name`)}</strong>
              <small>
                {unlocked
                  ? t(`play.scenario.${id}.text`)
                  : t("play.scenario.locked", {
                      scenario: t(`play.scenario.${SCENARIOS[index - 1].id}.name`),
                    })}
              </small>
              {reached ? (
                <small className="scenario-won" data-testid={`won-${id}`}>
                  {t("play.scenario.won", {
                    reached: objectives.filter((goal) => reached.includes(goal.kind)).length,
                    total: objectives.length,
                  })}
                </small>
              ) : null}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
