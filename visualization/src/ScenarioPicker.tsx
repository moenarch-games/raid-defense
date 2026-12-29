import { useTranslation } from "@moritzbrantner/i18n/react";
import { SCENARIOS } from "./scenarios";

/** Chooses the authored scenario for the next new game. */
export function ScenarioPicker({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="scenario-picker" data-testid="scenario-picker">
      <legend>{t("play.scenario.choose")}</legend>
      {SCENARIOS.map(({ id }) => (
        <label key={id} className={id === selected ? "selected" : ""}>
          <input
            type="radio"
            name="scenario"
            value={id}
            checked={id === selected}
            onChange={() => onSelect(id)}
            data-testid={`scenario-${id}`}
          />
          <span>
            <strong>{t(`play.scenario.${id}.name`)}</strong>
            <small>{t(`play.scenario.${id}.text`)}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
