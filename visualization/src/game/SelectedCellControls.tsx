import { useTranslation } from "@moritzbrantner/i18n/react";
import type { CellView } from "../simulationTypes";
import type { Message } from "./message";
import type { CoordinateDraft } from "./useBattlefieldSelection";
import { useSay } from "./useSay";
import { clampCellCoordinate } from "./viewModel";

type Grid = { width: number; height: number };

type SelectedCellControlsProps = {
  grid: Grid;
  selectedCell: CellView | null;
  draft: CoordinateDraft;
  /** Whether a building is armed, so the selection is where it would go. */
  placing: boolean;
  description: Message;
  onEditCoordinate: (axis: keyof CoordinateDraft, value: string) => void;
  onSelectCell: (cell: CellView) => void;
  onPlaceAt: (cell: CellView) => void;
  onCancelPlacement: () => void;
};

function MobileCellNudge({
  selectedCell,
  grid,
  onSelectCell,
}: {
  selectedCell: CellView;
  grid: Grid;
  onSelectCell: (cell: CellView) => void;
}) {
  const { t } = useTranslation();
  const nudge = (
    label: string,
    testId: string,
    arrow: string,
    dx: number,
    dz: number,
    disabled: boolean,
  ) => (
    <button
      type="button"
      aria-label={t(label)}
      data-testid={testId}
      disabled={disabled}
      onClick={() =>
        onSelectCell({
          x: clampCellCoordinate(selectedCell.x + dx, grid.width),
          z: clampCellCoordinate(selectedCell.z + dz, grid.height),
        })
      }
    >
      {arrow}
    </button>
  );

  return (
    <div className="mobile-cell-nudge" aria-label={t("play.controls.moveCell")}>
      {nudge("play.controls.moveWest", "cell-west", "←", -1, 0, selectedCell.x <= 0)}
      {nudge("play.controls.moveNorth", "cell-north", "↑", 0, -1, selectedCell.z <= 0)}
      <output data-testid="mobile-selected-cell" aria-label={t("play.controls.selectedCell")}>
        {selectedCell.x},{selectedCell.z}
      </output>
      {nudge("play.controls.moveSouth", "cell-south", "↓", 0, 1, selectedCell.z >= grid.height - 1)}
      {nudge("play.controls.moveEast", "cell-east", "→", 1, 0, selectedCell.x >= grid.width - 1)}
    </div>
  );
}

/**
 * Precise cell selection: coordinate fields, the touch nudge fallback, the optional
 * "place at selected cell" action while a building is armed, and the selection description.
 */
export function SelectedCellControls({
  grid,
  selectedCell,
  draft,
  placing,
  description,
  onEditCoordinate,
  onSelectCell,
  onPlaceAt,
  onCancelPlacement,
}: SelectedCellControlsProps) {
  const { t } = useTranslation();
  const say = useSay();
  return (
    <div className="cell-controls">
      <span className="eyebrow">
        {t(placing ? "play.controls.placing" : "play.controls.selectedTile")}
      </span>
      <div className="coordinate-inputs">
        {(["x", "z"] as const).map((axis) => (
          <label key={axis}>
            {axis.toUpperCase()}
            <input
              data-testid={`cell-${axis}`}
              type="number"
              min={0}
              max={(axis === "x" ? grid.width : grid.height) - 1}
              placeholder="–"
              value={draft[axis]}
              onChange={(event) => onEditCoordinate(axis, event.target.value)}
            />
          </label>
        ))}
      </div>
      {selectedCell ? (
        <MobileCellNudge selectedCell={selectedCell} grid={grid} onSelectCell={onSelectCell} />
      ) : (
        <output className="selected-tower" data-testid="mobile-selected-cell">
          {t("play.tile.none")}
        </output>
      )}
      {placing && selectedCell && (
        <button
          className="build-button precise-place-button"
          type="button"
          data-testid="place-selected-cell"
          onClick={() => onPlaceAt(selectedCell)}
        >
          {t("play.controls.placeAt", { x: selectedCell.x, z: selectedCell.z })}
        </button>
      )}
      {placing && (
        <button
          className="build-button cancel-place-button"
          type="button"
          data-testid="cancel-placement"
          title="Escape"
          onClick={onCancelPlacement}
        >
          {t("play.controls.cancel")}
        </button>
      )}
      <span className="selected-tower" data-testid="selected-building">
        {say(description)}
      </span>
    </div>
  );
}
