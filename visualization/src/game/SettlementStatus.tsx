import type { SettlementStatusView } from "./viewModel";

type SettlementStatusProps = {
  status: Pick<
    SettlementStatusView,
    | "wood"
    | "people"
    | "populationCapacity"
    | "hauling"
    | "cycleLabel"
    | "wave"
    | "completedWaves"
    | "raiders"
    | "forests"
    | "storageHouses"
    | "sawmills"
    | "constructionSites"
    | "towers"
  >;
};

/** Header strip of authoritative settlement counts and the day/rally/night cycle. */
export function SettlementStatus({ status }: SettlementStatusProps) {
  return (
    <dl className="status-strip" aria-label="Settlement status">
      <div title="Wood in the Town Hall and Storage houses, ready to spend">
        <dt>Wood</dt>
        <dd data-testid="wood-value">{status.wood}</dd>
      </div>
      <div title="Workers, and how many the settlement has room for">
        <dt>People</dt>
        <dd data-testid="people-value">
          {status.people}/{status.populationCapacity}
        </dd>
      </div>
      <div title="Time until the next raid, and whether one is on">
        <dt>Cycle</dt>
        <dd data-testid="cycle-timer">{status.cycleLabel}</dd>
      </div>
      <div title="The latest raid">
        <dt>Wave</dt>
        <dd data-testid="wave-value">{status.wave}</dd>
      </div>
      <div title="Raiders on the field">
        <dt>Raiders</dt>
        <dd data-testid="raider-count">{status.raiders}</dd>
      </div>
      <div title="Raids you have held off">
        <dt>Cleared</dt>
        <dd data-testid="completed-waves-value">{status.completedWaves}</dd>
      </div>
      <div title="Workers carrying wood right now">
        <dt>Hauling</dt>
        <dd data-testid="hauling-value">{status.hauling}</dd>
      </div>
      <div title="Finished towers">
        <dt>Towers</dt>
        <dd data-testid="tower-count">{status.towers}</dd>
      </div>
      <div title="Towers still waiting for wood">
        <dt>Building</dt>
        <dd data-testid="construction-count">{status.constructionSites}</dd>
      </div>
      <div title="Sawmills">
        <dt>Sawmills</dt>
        <dd data-testid="sawmill-count">{status.sawmills}</dd>
      </div>
      <div title="Storage houses">
        <dt>Stores</dt>
        <dd data-testid="storage-count">{status.storageHouses}</dd>
      </div>
      <div title="Forest tiles">
        <dt>Forests</dt>
        <dd data-testid="forest-count">{status.forests}</dd>
      </div>
    </dl>
  );
}
