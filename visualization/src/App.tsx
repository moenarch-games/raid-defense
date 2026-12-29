import { useTranslation } from "@moritzbrantner/i18n/react";
import { type ReactNode, useState } from "react";
import { BattlefieldPanel } from "./game/BattlefieldPanel";
import { BattlefieldView } from "./game/BattlefieldView";
import { BuildActions } from "./game/BuildActions";
import { GameFeedback } from "./game/GameFeedback";
import { GameOutcome } from "./game/GameOutcome";
import { GameWorld } from "./game/GameWorld";
import { Objectives } from "./game/Objectives";
import { PauseControl } from "./game/PauseControl";
import { SelectedCellControls } from "./game/SelectedCellControls";
import { SessionEvidence } from "./game/SessionEvidence";
import { SettlementStatus } from "./game/SettlementStatus";
import { useBattlefieldSelection } from "./game/useBattlefieldSelection";
import { useRaidDefenseSession } from "./game/useRaidDefenseSession";
import {
  deriveBuildOptions,
  deriveNotice,
  deriveOutcome,
  deriveSettlementStatus,
  deriveTileActions,
  describeSelection,
  PAUSED_NOTICE,
  placementName,
} from "./game/viewModel";
import { WaveControl } from "./game/WaveControl";
import { LoadingScreen, MessageScreen, ReloadButton } from "./MessageScreen";
import { openedBy, readScenarioProgress } from "./scenarioProgress";

type AppProps = {
  /** Stops the clock while something covers the game. */
  paused: boolean;
  /** Whether to show wood chips and impacts; off for players who want less motion. */
  effects: boolean;
  /** Buttons that leave the game or open help; shown in the top bar. */
  actions: ReactNode;
  onNewGame: () => void;
  onMenu: () => void;
};

/** The Raid Defense game screen: wires one simulation session to the game building blocks. */
function App({ paused, effects, actions, onNewGame, onMenu }: AppProps) {
  const { t } = useTranslation();
  const [viewLost, setViewLost] = useState(false);
  const [viewFailed, setViewFailed] = useState(false);
  const [stopped, setStopped] = useState(false);
  const { snapshot, feedback, refused, failure, scenarioId, issue, subscribeCues, announce } = useRaidDefenseSession({
    paused: paused || stopped || viewLost || viewFailed,
  });
  const selection = useBattlefieldSelection({
    grid: snapshot ? { width: snapshot.grid_width, height: snapshot.grid_height } : null,
    issue,
    announce,
  });

  if (failure) {
    const reason = failure.kind === "other" ? "start" : failure.kind;
    return (
      <MessageScreen
        title={t(`problem.${reason}.title`)}
        body={t(`problem.${reason}.body`)}
        detail={failure.detail}
        testId="start-failure"
      >
        {failure.kind === "save" ? (
          <button type="button" className="menu-button primary" onClick={onNewGame}>
            {t("game.newGame")}
          </button>
        ) : (
          <ReloadButton />
        )}
        <button type="button" className="menu-button" onClick={onMenu}>
          {t("game.toMenu")}
        </button>
      </MessageScreen>
    );
  }

  if (!snapshot) return <LoadingScreen message={t("game.loading")} />;

  const { selectedCell, placement } = selection;
  const status = deriveSettlementStatus(snapshot);
  const armedBuildingName = placement ? placementName(placement) : null;
  const outcome = deriveOutcome(snapshot);
  const grid = { width: snapshot.grid_width, height: snapshot.grid_height };

  return (
    <main className="game-shell" data-testid="raid-defense-game">
      <header className="top-bar">
        <h1>Raid Defense</h1>
        <SettlementStatus status={status} />
        <div className="top-actions">
          {actions}
          <PauseControl paused={stopped} enabled={outcome === null} onChange={setStopped} />
          <WaveControl
            label={status.waveActionLabel}
            canStart={status.canStartWave && !stopped}
            onStartWave={() => issue(status.waveCommand)}
          />
        </div>
      </header>

      <BattlefieldPanel
        meters={status}
        armedBuildingName={armedBuildingName}
        notice={stopped ? PAUSED_NOTICE : deriveNotice(snapshot)}
      >
        <BattlefieldView lost={viewLost} onFailed={() => setViewFailed(true)}>
          <GameWorld
            snapshot={snapshot}
            selectedCell={selectedCell}
            placement={placement}
            onSelectCell={selection.inspectCell}
            onPlace={selection.placeAt}
            subscribeCues={effects ? subscribeCues : null}
            onViewLost={setViewLost}
          />
        </BattlefieldView>
        <Objectives
          objectives={snapshot.objectives}
          className="scenario-objectives"
          testId="scenario-objectives"
        />
        {outcome ? (
          <GameOutcome
            key={outcome}
            outcome={outcome}
            completedRaids={snapshot.completed_waves}
            objectives={snapshot.objectives}
            openedScenario={
              outcome === "victory" && scenarioId !== null
                ? openedBy(scenarioId, readScenarioProgress())
                : null
            }
            onContinue={() => issue({ type: "continue_endless" })}
            onNewGame={onNewGame}
            onMenu={onMenu}
          />
        ) : null}
      </BattlefieldPanel>

      <section className="build-bar" aria-label={t("play.controls.build")} data-testid="mobile-command-dock">
        <SelectedCellControls
          grid={grid}
          selectedCell={selectedCell}
          draft={selection.coordinateDraft}
          placing={placement !== null}
          description={describeSelection(snapshot, selectedCell, placement)}
          onEditCoordinate={selection.editCoordinate}
          onSelectCell={selection.inspectCell}
          onPlaceAt={selection.placeAt}
          onCancelPlacement={selection.cancelPlacement}
        />
        <BuildActions
          options={deriveBuildOptions(snapshot)}
          armed={placement}
          tileActions={deriveTileActions(snapshot, selectedCell)}
          paused={stopped}
          onArm={selection.armPlacement}
          onCommand={issue}
        />
        <GameFeedback message={feedback} refused={refused} />
      </section>

      <SessionEvidence
        seed={snapshot.seed}
        gridWidth={snapshot.grid_width}
        gridHeight={snapshot.grid_height}
        contractVersion={snapshot.contract_version}
        projectiles={status.projectiles}
        checksum={snapshot.checksum}
      />
    </main>
  );
}

export default App;
