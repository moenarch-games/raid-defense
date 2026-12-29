import { useTranslation } from "@moritzbrantner/i18n/react";
import type { SnapshotView } from "../simulationTypes";
import { useSay } from "./useSay";
import { describeObjective } from "./viewModel";

/** The optional goals of the scenario and how they stand. */
export function Objectives({
  objectives,
  className,
  testId,
}: {
  objectives: SnapshotView["objectives"];
  className: string;
  testId: string;
}) {
  const { t } = useTranslation();
  const say = useSay();
  if (objectives.length === 0) return null;
  return (
    <ul className={className} aria-label={t("play.objective.label")} data-testid={testId}>
      {objectives.map((objective) => (
        <li key={objective.kind} className={`objective ${objective.status}`} data-status={objective.status}>
          <span role="img" aria-label={t(`play.objective.status.${objective.status}`)}>
            {{ open: "○", achieved: "✓", failed: "✗" }[objective.status]}
          </span>
          <span>{say(describeObjective(objective))}</span>
        </li>
      ))}
    </ul>
  );
}
