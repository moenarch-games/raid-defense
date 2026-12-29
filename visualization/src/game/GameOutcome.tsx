import { useTranslation } from "@moritzbrantner/i18n/react";
import { useState } from "react";
import type { SnapshotView } from "../simulationTypes";
import { Objectives } from "./Objectives";
import type { GameOutcome as Outcome } from "./viewModel";

/** Says how the run ended and offers what to do next. Can be closed to look at the settlement. */
export function GameOutcome({
  outcome,
  completedRaids,
  objectives,
  openedScenario,
  onContinue,
  onNewGame,
  onMenu,
}: {
  outcome: Outcome;
  completedRaids: number;
  objectives: SnapshotView["objectives"];
  /** Id of the scenario that this victory opened. */
  openedScenario: string | null;
  /** Goes on with endless raids; only offered after a victory. */
  onContinue: () => void;
  onNewGame: () => void;
  onMenu: () => void;
}) {
  const { t } = useTranslation();
  const [closed, setClosed] = useState(false);
  if (closed) return null;

  return (
    <section
      className="battlefield-message"
      role="dialog"
      aria-labelledby="outcome-title"
      aria-describedby="outcome-text"
      data-testid="game-outcome"
      onKeyDown={(event) => {
        if (event.key === "Escape") setClosed(true);
      }}
    >
      <h2 id="outcome-title">{t(`game.${outcome}.title`)}</h2>
      <p id="outcome-text">
        {t(`game.${outcome}.body`)} {t("game.outcomeRaids", { count: completedRaids })}
      </p>
      {outcome === "defeat" ? null : (
        <Objectives objectives={objectives} className="outcome-objectives" testId="outcome-objectives" />
      )}
      {openedScenario ? (
        <p data-testid="opened-scenario">
          {t("game.openedScenario", { scenario: t(`play.scenario.${openedScenario}.name`) })}
        </p>
      ) : null}
      <div className="menu-actions">
        {outcome === "victory" ? (
          <button
            type="button"
            className="menu-button primary"
            onClick={onContinue}
            data-testid="continue-endless"
            autoFocus
          >
            {t("game.continueEndless")}
          </button>
        ) : null}
        <button
          type="button"
          className={outcome === "victory" ? "menu-button" : "menu-button primary"}
          onClick={onNewGame}
          autoFocus={outcome !== "victory"}
        >
          {t("game.newGame")}
        </button>
        <button type="button" className="menu-button" onClick={() => setClosed(true)}>
          {t("game.keepWatching")}
        </button>
        <button type="button" className="menu-button" onClick={onMenu}>
          {t("game.toMenu")}
        </button>
      </div>
    </section>
  );
}
