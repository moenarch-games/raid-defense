import type { PlacementChoice } from "./viewModel";

// The pictures of the interface. `bun run pictures` takes them with the game's own renderer, so
// they look like what the player will build.

const picture = (file: string, base: string = import.meta.env.BASE_URL) => `${base}art/${file}.webp`;

/** The portrait of a building on its build button. */
export function buildingPicture(placement: PlacementChoice) {
  return picture(`build/${placement.kind === "tower" ? placement.archetype : placement.kind}`);
}

export const scenarioPicture = (id: string) => picture(`scenario/${id}`);

/** The valley behind the menu, for wide and for tall screens. */
export const VALLEY = { wide: picture("valley"), tall: picture("valley-tall") };
