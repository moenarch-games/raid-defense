import { useTranslation } from "@moritzbrantner/i18n/react";
import { Icon } from "./Icon";
import type { Message } from "./message";
import { useSay } from "./useSay";

type WaveControlProps = {
  label: Message;
  canStart: boolean;
  onStartWave: () => void;
};

/** Manual raid trigger; the Rust core decides when the rally and the raid actually happen. */
export function WaveControl({ label, canStart, onStartWave }: WaveControlProps) {
  const { t } = useTranslation();
  const say = useSay();
  return (
    <button
      className="wave-button"
      type="button"
      disabled={!canStart}
      title={t("play.controls.startRaidHint")}
      onClick={onStartWave}
      data-testid="start-wave"
    >
      <Icon name="horn" />
      {say(label)}
    </button>
  );
}
