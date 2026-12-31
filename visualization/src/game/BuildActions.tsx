import type { RaidDefenseCommand } from "../simulationTypes";
import { Icon } from "./Icon";
import { buildingPicture } from "./pictures";
import { useSay } from "./useSay";
import { samePlacement, type BuildOption, type PlacementChoice, type TileAction } from "./viewModel";

type BuildActionsProps = {
  options: BuildOption[];
  armed: PlacementChoice | null;
  /** What can be done with the selected tile. */
  tileActions: TileAction[];
  /** Orders wait while the player has stopped the clock. */
  paused: boolean;
  onArm: (placement: PlacementChoice) => void;
  onCommand: (command: RaidDefenseCommand) => void;
};

/**
 * Build buttons arm presentation-only placement intent; tile actions issue a command for the
 * inspected tile. Neither owns the command path.
 */
export function BuildActions({
  options,
  armed,
  tileActions,
  paused,
  onArm,
  onCommand,
}: BuildActionsProps) {
  const say = useSay();
  return (
    <div className="tower-actions">
      {options.map((option) => (
        <button
          key={option.testId}
          className={option.placement.kind === "tower" ? "build-button" : "build-button economy-button"}
          type="button"
          aria-pressed={samePlacement(armed, option.placement)}
          disabled={!option.available || paused}
          title={say(option.purpose)}
          onClick={() => onArm(option.placement)}
          data-testid={option.testId}
        >
          <img src={buildingPicture(option.placement)} alt="" width={64} height={64} decoding="async" />
          <span>
            {say(option.name)} <small>{say(option.note)}</small>
          </span>
        </button>
      ))}
      {tileActions.map((action) => (
        <button
          key={action.id}
          className="build-button upgrade-button"
          type="button"
          disabled={!action.available || paused}
          onClick={() => action.command && onCommand(action.command)}
          data-testid={action.testId}
        >
          <Icon name="upgrade" />
          <span>
            {say(action.label)} <small>{say(action.note)}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
