import { VALLEY } from "./game/pictures";

/** The valley at dusk behind the menu and the settings. It says nothing, so nobody hears of it. */
export function Valley() {
  return (
    <picture className="valley" aria-hidden="true">
      <source media="(max-aspect-ratio: 4/5)" srcSet={VALLEY.tall} />
      <img src={VALLEY.wide} alt="" decoding="async" />
    </picture>
  );
}
