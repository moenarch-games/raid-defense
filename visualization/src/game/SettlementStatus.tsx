import { useTranslation } from "@moritzbrantner/i18n/react";
import { Icon, type IconName } from "./Icon";
import { useSay } from "./useSay";
import type { SettlementStatusView } from "./viewModel";

type SettlementStatusProps = {
  status: SettlementStatusView;
};

/** Header strip of authoritative settlement counts and the day/rally/night cycle. */
export function SettlementStatus({ status }: SettlementStatusProps) {
  const { t } = useTranslation();
  const say = useSay();
  const entries: [name: IconName, testId: string, value: string | number][] = [
    ["wood", "wood-value", status.wood],
    ["people", "people-value", `${status.people}/${status.populationCapacity}`],
    ["cycle", "cycle-timer", say(status.cycleLabel)],
    ["wave", "wave-value", status.wave],
    ["raiders", "raider-count", status.raiders],
    ["cleared", "completed-waves-value", status.completedWaves],
    ["hauling", "hauling-value", status.hauling],
    ...(status.onDuty > 0
      ? ([["duty", "duty-value", status.onDuty]] satisfies [IconName, string, number][])
      : []),
    ["towers", "tower-count", status.towers],
    ["building", "construction-count", status.constructionSites],
    ["sawmills", "sawmill-count", status.sawmills],
    ["stores", "storage-count", status.storageHouses],
    ["forests", "forest-count", status.forests],
  ];
  return (
    <dl className="status-strip" aria-label={t("play.status.label")}>
      {entries.map(([name, testId, value]) => (
        <div key={name} title={t(`play.status.${name}Hint`)}>
          <Icon name={name} />
          <dt>{t(`play.status.${name}`)}</dt>
          <dd data-testid={testId}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
