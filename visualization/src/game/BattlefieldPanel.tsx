import { useTranslation } from "@moritzbrantner/i18n/react";
import type { ReactNode } from "react";
import { GameNotice } from "./GameNotice";
import type { Message } from "./message";
import { useSay } from "./useSay";
import type { GameNotice as GameNoticeView, SettlementStatusView } from "./viewModel";

type BattlefieldPanelProps = {
  meters: Pick<
    SettlementStatusView,
    | "townHealth"
    | "townMaxHealth"
    | "townHealthPercent"
    | "wood"
    | "woodCapacity"
    | "woodPercent"
    | "houseLockLabel"
  >;
  /** Name of the armed building, or null while the player is inspecting. */
  armedBuildingName: Message | null;
  notice: GameNoticeView | null;
  /** The 3D world framed by this panel. */
  children: ReactNode;
};

/** Frames the battlefield with Town Hall health, settlement storage and the touch hint. */
export function BattlefieldPanel({ meters, armedBuildingName, notice, children }: BattlefieldPanelProps) {
  const { t } = useTranslation();
  const say = useSay();
  return (
    <section className="battlefield" data-testid="world-3d" aria-label={t("play.controls.battlefield")}>
      {children}
      <div className="town-health" aria-label={t("play.status.label")}>
        <span>
          {t("play.meter.townHall", { health: meters.townHealth, max: meters.townMaxHealth })}
        </span>
        <span className="health-track" aria-hidden="true">
          <span style={{ width: `${meters.townHealthPercent}%` }} />
        </span>
        <span>{t("play.meter.wood", { wood: meters.wood, capacity: meters.woodCapacity })}</span>
        <span className="wood-track" aria-hidden="true">
          <span style={{ width: `${meters.woodPercent}%` }} />
        </span>
        <span data-testid="house-lock-state">{say(meters.houseLockLabel)}</span>
      </div>
      <GameNotice notice={notice} />
      <p className="mobile-world-hint" data-testid="mobile-world-hint">
        {armedBuildingName
          ? t("play.controls.touchPlace", { building: say(armedBuildingName) })
          : t("play.controls.touchInspect")}
      </p>
    </section>
  );
}
