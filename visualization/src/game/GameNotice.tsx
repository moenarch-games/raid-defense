import { useSay } from "./useSay";
import type { GameNotice as GameNoticeView } from "./viewModel";

/** One line over the battlefield: the coming raid, a stalled settlement, or the next first step. */
export function GameNotice({ notice }: { notice: GameNoticeView | null }) {
  const say = useSay();
  return (
    <div className={`game-notice ${notice ? `tone-${notice.tone}` : "empty"}`} data-testid="game-notice">
      <p role="status">{notice ? say(notice.text) : null}</p>
      {notice?.live ? <span data-testid="game-notice-live">{say(notice.live)}</span> : null}
    </div>
  );
}
