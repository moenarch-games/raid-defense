import { useTranslation } from "@moritzbrantner/i18n/react";
import { useEffect } from "react";
import { Icon } from "./Icon";

type PauseControlProps = {
  paused: boolean;
  /** False once there is nothing left to stop, for example after the last raid. */
  enabled: boolean;
  onChange: (paused: boolean) => void;
};

function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && target.closest("input, select, textarea") !== null;
}

/** Stops and restarts the clock, by button or with the P key. */
export function PauseControl({ paused, enabled, onChange }: PauseControlProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.toLowerCase() === "p" && !isTyping(event.target)) onChange(!paused);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, paused, onChange]);

  return (
    <button
      className="bar-button"
      type="button"
      aria-pressed={paused}
      disabled={!enabled}
      title={t("play.controls.pauseHint")}
      onClick={() => onChange(!paused)}
      data-testid="pause-game"
    >
      <Icon name={paused ? "play" : "pause"} />
      {t(paused ? "play.controls.goOn" : "play.controls.pause")}
    </button>
  );
}
