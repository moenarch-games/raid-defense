/** Live region announcing the latest command, simulation or placement feedback. */
export function GameFeedback({ message, refused }: { message: string; refused: boolean }) {
  return (
    <p className={refused ? "feedback-line refused" : "feedback-line"} role="status" aria-live="polite" data-testid="event-feedback">
      {message}
    </p>
  );
}
