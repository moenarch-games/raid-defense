import { useCallback, useEffect, useRef, useState } from "react";
import { GameFilesError, RaidDefenseSimulationClient, SavedGameError } from "../simulationClient";
import type { DispatchResponse, RaidDefenseCommand, SnapshotView, TickCue } from "../simulationTypes";
import { message, type Message } from "./message";
import { describeError, describeEvent, isConsequentialTick, TICK_INTERVAL_MS } from "./viewModel";

const DEFAULT_SEED = 0x5eed;
/** Most ticks one clock callback may catch up after a slow frame (1 s at the 100 ms cadence). */
const MAX_CATCH_UP_TICKS = 10;
const INITIALIZING_FEEDBACK = message("play.feedback.loading");
const READY_FEEDBACK = message("play.feedback.ready");

/** The part of the simulation client the session needs: one query, one clock step, one command path. */
export type SimulationSessionClient = {
  snapshot(): SnapshotView;
  advanceTick(): DispatchResponse;
  dispatch(command: RaidDefenseCommand): DispatchResponse;
  /** The authored scenario, when the client knows it. */
  scenarioId?(): string;
};

/** Why a session did not start. `detail` is the technical error text. */
export type SessionFailure = { kind: "files" | "save" | "other"; detail: string };

export type RaidDefenseSessionOptions = {
  createClient?: () => Promise<SimulationSessionClient>;
  tickIntervalMs?: number;
  /** Stops the live clock and holds back commands, for example while the player has paused. */
  paused?: boolean;
};

export type RaidDefenseSession = {
  /** Latest authoritative snapshot, or null until the simulation has started. */
  snapshot: SnapshotView | null;
  /** Latest player-facing feedback message. */
  feedback: Message;
  /** Whether the latest feedback says that a player command was refused. */
  refused: boolean;
  /** Set when the session could not start. */
  failure: SessionFailure | null;
  /** Id of the authored scenario, or null when unknown. */
  scenarioId: string | null;
  /** The single player-command path. Returns null while no simulation is running or it is paused. */
  issue: (command: RaidDefenseCommand) => DispatchResponse | null;
  /** Hands every cue of the live clock to the listener, once. Returns how to stop listening. */
  subscribeCues: (listener: (cues: TickCue[]) => void) => () => void;
  /** Reports a presentation-only event (such as arming or cancelling placement) as feedback. */
  announce: (text: Message) => void;
};

function createDefaultClient(): Promise<SimulationSessionClient> {
  return RaidDefenseSimulationClient.create(DEFAULT_SEED);
}

function describeFailure(error: unknown): SessionFailure {
  const kind =
    error instanceof GameFilesError ? "files" : error instanceof SavedGameError ? "save" : "other";
  return { kind, detail: error instanceof Error ? error.message : String(error) };
}

/**
 * Owns one Raid Defense simulation session: the client lifetime, the live clock (direct
 * simulation steps, never tick commands), the player-command path, and feedback events.
 */
export function useRaidDefenseSession(options: RaidDefenseSessionOptions = {}): RaidDefenseSession {
  const createClientRef = useRef(options.createClient ?? createDefaultClient);
  const tickIntervalMs = options.tickIntervalMs ?? TICK_INTERVAL_MS;
  const [client, setClient] = useState<SimulationSessionClient | null>(null);
  const [snapshot, setSnapshot] = useState<SnapshotView | null>(null);
  const paused = options.paused ?? false;
  const [feedback, setFeedback] = useState<Message>(INITIALIZING_FEEDBACK);
  const [refused, setRefused] = useState(false);
  const [failure, setFailure] = useState<SessionFailure | null>(null);

  useEffect(() => {
    let cancelled = false;
    void createClientRef
      .current()
      .then((simulation) => {
        if (cancelled) return;
        const initial = simulation.snapshot();
        setClient(simulation);
        setSnapshot(initial);
        setFeedback(READY_FEEDBACK);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const reason = describeFailure(error);
          setFailure(reason);
          setFeedback(message("play.feedback.startFailed", { detail: reason.detail }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const cueListeners = useRef(new Set<(cues: TickCue[]) => void>());
  const subscribeCues = useCallback((listener: (cues: TickCue[]) => void) => {
    cueListeners.current.add(listener);
    return () => {
      cueListeners.current.delete(listener);
    };
  }, []);

  const townHealth = snapshot?.town_health;

  // Fixed-step live clock: each callback advances every tick that is due by wall-clock time (up to
  // MAX_CATCH_UP_TICKS), so a slow render frame delays ticks instead of dropping them and game time
  // keeps the configured cadence. Ticks are still plain sequential steps, so outcomes depend only on
  // the tick count; a longer stall (such as a background tab) drops its backlog rather than jumping.
  useEffect(() => {
    if (!client || paused || townHealth === undefined || townHealth === 0) return;
    let due = performance.now() + tickIntervalMs;
    const timer = window.setInterval(() => {
      const now = performance.now();
      let steps = Math.floor((now - due) / tickIntervalMs) + 1;
      if (steps > MAX_CATCH_UP_TICKS) {
        steps = MAX_CATCH_UP_TICKS;
        due = now;
      } else {
        due += (steps - 1) * tickIntervalMs;
      }
      due += tickIntervalMs;
      let latest: DispatchResponse | null = null;
      let event: Message | null = null;
      const cues: TickCue[] = [];
      for (let step = 0; step < steps; step += 1) {
        latest = client.advanceTick();
        if (!latest.ok) {
          event = describeError(latest.error?.code ?? "unknown_error");
          break;
        }
        cues.push(...latest.cues);
        if (isConsequentialTick(latest.event)) event = describeEvent(latest.event);
        if (latest.snapshot.town_health === 0) break;
      }
      if (latest) setSnapshot(latest.snapshot);
      if (cues.length > 0) for (const listener of cueListeners.current) listener(cues);
      if (event !== null) {
        setFeedback(event);
        setRefused(false);
      }
    }, tickIntervalMs);
    return () => window.clearInterval(timer);
  }, [client, paused, townHealth, tickIntervalMs]);

  const issue = useCallback(
    (command: RaidDefenseCommand) => {
      if (!client) return null;
      // Orders wait while the clock stands still, so pausing gives no extra time to build.
      if (paused) {
        setRefused(true);
        setFeedback(describeError("paused"));
        return null;
      }
      const response = client.dispatch(command);
      setSnapshot(response.snapshot);
      setRefused(!response.ok);
      setFeedback(
        response.ok
          ? describeEvent(response.event)
          : describeError(response.error?.code ?? "unknown_error"),
      );
      return response;
    },
    [client, paused],
  );

  const announce = useCallback((text: Message) => {
    setFeedback(text);
    setRefused(false);
  }, []);

  return {
    snapshot,
    feedback,
    refused,
    failure,
    scenarioId: client?.scenarioId?.() ?? null,
    issue,
    subscribeCues,
    announce,
  };
}
