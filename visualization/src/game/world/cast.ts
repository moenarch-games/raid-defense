import type { EntityView, RaiderArchetype } from "../../simulationTypes";
import type { Held, Outfit } from "./crowd";
import type { ClipName, Figure } from "./peopleKit";

// Who is who: which person of the kit stands for a settler or a raider, in which colors, with
// what in the hands, and how they move. All of it follows from the entity's id and state, so a
// person keeps their face for the whole game and nothing here can change what they do.

/** Always the same number from 0 to 1 for the same id and question. */
export function chance(id: number, question: number): number {
  const wave = Math.sin(id * 12.9898 + question * 78.233) * 43758.5453;
  return wave - Math.floor(wave);
}

const pick = <T>(list: readonly T[], id: number, question: number): T =>
  list[Math.floor(chance(id, question) * list.length)];

export type Look = {
  figure: Figure;
  /** Height on the battlefield compared with the person of the kit. */
  scale: number;
  outfit: Outfit;
  /** What they hold while their hands are free. */
  weapons: Held[];
};

const SETTLERS: readonly Figure[] = [
  "settler-man",
  "settler-woman",
  "farm-man",
  "farm-woman",
  "farm-hand",
];
/** Greens, blues and creams: nobody of the settlement wears the raiders' red and black. */
const TOPS = ["#5a8a5c", "#4d8fd1", "#e0d2b0", "#57b39a", "#8fae5a", "#6fa3c8", "#d9b45c"];
const BOTTOMS = ["#6b5a48", "#4f6f8a", "#7a6248", "#46689a", "#5b6b4a"];
const SKINS = ["#f6d3b3", "#f0c19a", "#e0a578", "#c98a5e", "#a56c45", "#7d4f34", "#5b3828"];
const HAIR = ["#2a1d1a", "#4a2e20", "#7a4a29", "#a8642f", "#d9a14f", "#c4542a", "#9a948c"];
const SETTLER_SCALE = 0.37;

function settler(id: number): Look {
  const skin = pick(SKINS, id, 2);
  const bottom = pick(BOTTOMS, id, 4);
  const figure = SETTLERS[id % SETTLERS.length];
  return {
    figure,
    scale: SETTLER_SCALE * (0.95 + chance(id, 1) * 0.1),
    // Gloves stay gloves; dungarees go with their trousers.
    outfit: {
      skin,
      ...(figure === "farm-hand" ? {} : { hands: skin }),
      hair: pick(HAIR, id, 3),
      top: pick(TOPS, id, 5),
      bottom,
      ...(figure === "farm-woman" ? { over: bottom } : {}),
      // Red headscarves are the raiders'.
      ...(figure === "farm-hand" ? { hat: pick(["#3f77b5", "#e0c060", "#57957a"], id, 6) } : {}),
    },
    weapons: [],
  };
}

const RAIDER_SCALE: Record<RaiderArchetype, number> = {
  basic: 0.43,
  advanced: 0.46,
  elite: 0.53,
  boss: 0.8,
};
const REDS = ["#a5443a", "#b8382c", "#8a3430", "#9c5a40"];

const CLUB: Held = { item: "club", socket: "hand_r.weapon" };
const TORCH: Held = { item: "torch", socket: "hand_r.weapon" };
const BOW: Held = { item: "bow", socket: "hand_l.bow" };
const AXE: Held = { item: "axe", socket: "hand_r.weapon", scale: 1.2 };
const SHIELD: Held = { item: "shield", socket: "hand_l.shield" };
const SWORD: Held = { item: "sword", socket: "hand_r.weapon" };

const RABBLE: readonly { figure: Figure; weapons: Held[] }[] = [
  { figure: "raider-bandit", weapons: [CLUB] },
  { figure: "raider-torch", weapons: [TORCH] },
  { figure: "raider-archer", weapons: [BOW] },
];

/** Raiders of one rank look alike from afar: a loose band, shields, big armored axemen, the chief. */
function raider(id: number, archetype: RaiderArchetype): Look {
  const skin = pick(SKINS, id, 2);
  const scale = RAIDER_SCALE[archetype] * (archetype === "boss" ? 1 : 0.96 + chance(id, 1) * 0.08);
  const outfit: Outfit = { skin, hands: skin, hair: pick(HAIR, id, 3) };
  switch (archetype) {
    case "basic": {
      const { figure, weapons } = RABBLE[id % RABBLE.length];
      return {
        figure,
        weapons,
        scale,
        outfit: { ...outfit, top: pick(REDS, id, 5), over: "#7d4634", bottom: "#5d4c40" },
      };
    }
    case "advanced":
      return { figure: "raider-shield", weapons: [SWORD, SHIELD], scale, outfit };
    case "elite":
      return { figure: "raider-brute", weapons: [AXE], scale, outfit };
    case "boss":
      return { figure: "raider-chief", weapons: [AXE], scale, outfit: {} };
  }
}

export function lookOf(entity: Pick<EntityView, "id" | "kind" | "raider_archetype">): Look {
  return entity.kind === "raider"
    ? raider(entity.id, entity.raider_archetype ?? "basic")
    : settler(entity.id);
}

// ---- movement

/** A walk, a trot or a run, for a figure's speed in metres a second at its own size. */
export function gait(
  speed: number,
  { carrying, shield, fleeing }: { carrying: boolean; shield: boolean; fleeing: boolean },
): ClipName {
  if (speed < 1.75) return carrying ? "Carry_Walk" : "Walk_Brisk";
  if (speed < 2.4) return carrying ? "Jog_Carry" : shield ? "Jog_Guard" : "Jog";
  if (carrying) return "Run_Carry";
  if (shield) return "Run_Shield";
  return fleeing ? "Flee" : "Run";
}

/** How far a run may stretch in the air: the clip's own flight, this much faster at most. */
const FLIGHT_PACE = 1.25;

/**
 * Moves a gait on. While a foot stands, the clip goes exactly as fast as the ground passes, so
 * the foot stays where it was put. In the air nothing holds the figure, so a fast one leaps
 * further instead of moving its legs faster than anybody can.
 */
export function advanceGait(
  phase: number,
  seconds: number,
  speed: number,
  clip: { seconds: number; speed: number; stands: readonly [number, number][] },
): { phase: number; air: number } {
  const ratio = clip.speed > 0 ? speed / clip.speed : 1;
  let rest = seconds;
  let now = phase % 1;
  // A frame may cross from standing to flying and back.
  for (let step = 0; step < 6 && rest > 1e-6; step += 1) {
    const stand = clip.stands.find(([from, to]) => now >= from && now < to);
    const next = stand
      ? stand[1]
      : Math.min(1, ...clip.stands.map(([from]) => from).filter((from) => from > now));
    const rate = (stand ? ratio : Math.min(ratio, FLIGHT_PACE)) / clip.seconds;
    const needed = (next - now) / rate;
    if (needed > rest) {
      now += rest * rate;
      rest = 0;
    } else {
      rest -= needed;
      now = next >= 1 ? 0 : next;
    }
  }
  return { phase: now, air: ratio > FLIGHT_PACE ? airborne(now, clip.stands) : 0 };
}

/** How far through a leap the clip is: 0 on the ground, 1 at the top. */
function airborne(phase: number, stands: readonly [number, number][]) {
  if (stands.length === 0 || stands.some(([from, to]) => phase >= from && phase < to)) return 0;
  const ends = stands.map(([, to]) => to).filter((to) => to <= phase);
  const from = ends.length > 0 ? Math.max(...ends) : Math.max(...stands.map(([, to]) => to)) - 1;
  const starts = stands.map(([start]) => start).filter((start) => start > phase);
  const to =
    starts.length > 0 ? Math.min(...starts) : Math.min(...stands.map(([start]) => start)) + 1;
  return Math.sin((Math.PI * (phase - from)) / Math.max(1e-6, to - from));
}
