import type { Message } from "./message";
import { useSay } from "./useSay";

/** Live region announcing the latest command, simulation or placement feedback. */
export function GameFeedback({ message, refused }: { message: Message; refused: boolean }) {
  const say = useSay();
  return (
    <p className={refused ? "feedback-line refused" : "feedback-line"} role="status" aria-live="polite" data-testid="event-feedback">
      {say(message)}
    </p>
  );
}
