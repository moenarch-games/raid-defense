import { useCallback, useEffect, useRef, useState } from "react";
import { RaidDefenseSimulationClient } from "../simulationClient";
import type { DispatchResponse, RaidDefenseCommand, SnapshotView } from "../simulationTypes";
import { describeError, describeEvent, isConsequentialTick, TICK_INTERVAL_MS } from "./viewModel";

const DEFAULT_SEED = 0x5eed;
/** Most ticks one clock callback may catch up after a slow frame (1 s at the 100 ms cadence). */
const MAX_CATCH_UP_TICKS = 10;
const INITIALIZING_FEEDBACK = "Initializing deterministic defense grid…";
const READY_FEEDBACK =
  "People gather trees, carry raw wood to sawmills, haul mill stock into settlement storage, and physically deliver tower materials.";

/** The part of the simulation client the session needs: one query, one clock step, one command path. */
export type SimulationSessionClient = {
  snapshot(): SnapshotView;
  advanceTick(): DispatchResponse;
  dispatch(command: RaidDefenseCommand): DispatchResponse;
};

export type RaidDefenseSessionOptions = {
  createClient?: () => Promise<SimulationSessionClient>;
  tickIntervalMs?: number;
};

export type RaidDefenseSession = {
  /** Latest authoritative snapshot, or null until the simulation has started. */
  snapshot: SnapshotView | null;
  /** Latest player-facing feedback message. */
  feedback: string;
  /** The single player-command path. Returns null while no simulation is running. */
  issue: (command: RaidDefenseCommand) => DispatchResponse | null;
  /** Reports a presentation-only event (such as arming or cancelling placement) as feedback. */
  announce: (message: string) => void;
};

function createDefaultClient(): Promise<SimulationSessionClient> {
  return RaidDefenseSimulationClient.create(DEFAULT_SEED);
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
  const [feedback, setFeedback] = useState(INITIALIZING_FEEDBACK);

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
          setFeedback(error instanceof Error ? error.message : "Failed to initialize the simulation.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const townHealth = snapshot?.town_health;

  // Fixed-step live clock: each callback advances every tick that is due by wall-clock time (up to
  // MAX_CATCH_UP_TICKS), so a slow render frame delays ticks instead of dropping them and game time
  // keeps the configured cadence. Ticks are still plain sequential steps, so outcomes depend only on
  // the tick count; a longer stall (such as a background tab) drops its backlog rather than jumping.
  useEffect(() => {
    if (!client || townHealth === undefined || townHealth === 0) return;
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
      let event: string | null = null;
      for (let step = 0; step < steps; step += 1) {
        latest = client.advanceTick();
        if (!latest.ok) {
          event = describeError(latest.error?.code ?? "unknown_error");
          break;
        }
        if (isConsequentialTick(latest.event)) event = describeEvent(latest.event);
        if (latest.snapshot.town_health === 0) break;
      }
      if (latest) setSnapshot(latest.snapshot);
      if (event !== null) setFeedback(event);
    }, tickIntervalMs);
    return () => window.clearInterval(timer);
  }, [client, townHealth, tickIntervalMs]);

  const issue = useCallback(
    (command: RaidDefenseCommand) => {
      if (!client) return null;
      const response = client.dispatch(command);
      setSnapshot(response.snapshot);
      setFeedback(
        response.ok
          ? describeEvent(response.event)
          : describeError(response.error?.code ?? "unknown_error"),
      );
      return response;
    },
    [client],
  );

  return { snapshot, feedback, issue, announce: setFeedback };
}
