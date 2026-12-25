import { useTranslation } from "@moritzbrantner/i18n/react";
import { useState } from "react";
import type { GameOutcome as Outcome } from "./viewModel";

/** Says how the run ended and offers what to do next. Can be closed to look at the settlement. */
export function GameOutcome({
  outcome,
  completedRaids,
  onNewGame,
  onMenu,
}: {
  outcome: Outcome;
  completedRaids: number;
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
      <div className="menu-actions">
        <button type="button" className="menu-button primary" onClick={onNewGame} autoFocus>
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
