import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./GameWiki.css";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The button that opens the field guide, and the guide itself. */
export function GameWiki({
  className,
  onOpenChange,
  children,
}: {
  className: string;
  /** Lets the game stop its clock while the guide is open. */
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;

    // The dialog is rendered next to the page, so the whole page behind it can be switched off.
    const page = document.getElementById("root");
    page?.setAttribute("inert", "");
    onOpenChange?.(true);

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }

      if (event.key !== "Tab") return;

      const dialog = dialogRef.current;
      if (!dialog) return;

      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      page?.removeAttribute("inert");
      onOpenChange?.(false);
      launcherRef.current?.focus();
    };
  }, [open, onOpenChange]);

  return (
    <>
      <button
        ref={launcherRef}
        className={className}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="open-wiki"
      >
        {children}
      </button>

      {open ? createPortal(
        <div
          className="wiki-backdrop"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) {
              setOpen(false);
            }
          }}
        >
          <section
            ref={dialogRef}
            className="wiki-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wiki-title"
            data-testid="game-wiki"
          >
            <header className="wiki-header">
              <div>
                <h2 id="wiki-title">Raid Defense field guide</h2>
                {onOpenChange ? <p>The game is paused while you read.</p> : null}
              </div>
              <button
                className="wiki-close"
                type="button"
                onClick={() => setOpen(false)}
                autoFocus
                aria-label="Close field guide"
                data-testid="close-wiki"
              >
                Close
              </button>
            </header>

            <div className="wiki-content">
              <section>
                <h3>How to play</h3>
                <p>
                  Hold the Town Hall until the last raid is over. By day your workers gather wood
                  and you build. When the day ends, raiders come in through the gates at the edges
                  of the map.
                </p>
                <ol>
                  <li>Build a Sawmill near trees. It is your source of wood.</li>
                  <li>Build an Arrow tower between a gate and the Town Hall.</li>
                  <li>Keep adding towers and upgrades. Each raid brings different raiders.</li>
                </ol>
              </section>

              <section>
                <h3>Controls</h3>
                <dl>
                  <dt>Build</dt>
                  <dd>
                    Choose a building, then a tile. Cancel or Escape stops placing. You can also set
                    the tile with X and Z, or with the arrows on a phone.
                  </dd>
                  <dt>Look around</dt>
                  <dd>Drag to turn the view. Scroll or pinch to zoom.</dd>
                  <dt>Inspect and upgrade</dt>
                  <dd>Click or tap a tile to see what is on it. Select a tower to upgrade it.</dd>
                  <dt>Start raid now</dt>
                  <dd>Calls the next raid early. You do not have to: raids also come on their own.</dd>
                  <dt>Take a break</dt>
                  <dd>Time stands still in the menu. The game saves itself in this browser.</dd>
                </dl>
              </section>

              <section>
                <h3>Forests, sawmills, and storage</h3>
                <p>
                  Workers walk to a forest, cut wood and carry it to a Sawmill, however far away it
                  is. From there they carry it to the Town Hall or a Storage house. Only wood that
                  has arrived there can be spent, so short ways pay off.
                </p>
                <p>
                  A forest that is used up grows back completely after a while. When storage is full,
                  workers cannot unload: spend wood or build a Storage house.
                </p>
              </section>

              <section>
                <h3>Workers and construction</h3>
                <p>
                  Workers do their jobs on their own. A new tower is a building site until they have
                  carried enough wood to it, and it does not shoot before that. Other buildings are
                  ready at once. During a raid all work stops, so finish towers by day. If storage is
                  full, workers carry their wood straight to a building site.
                </p>
              </section>

              <section>
                <h3>Defenses</h3>
                <p>
                  Arrow towers shoot fast at raiders close by. Cannon towers shoot slowly, hit hard
                  and reach farther. Buildings block the way, so you can lead raiders along your
                  towers, but one way through must stay open for raiders and workers.
                </p>
              </section>

              <section>
                <h3>Raiders</h3>
                <p>
                  Raiders go to the nearest Storage house or Town Hall that holds wood and steal from
                  it. When there is no stored wood left, they attack the Town Hall. The game is lost
                  when its health reaches zero.
                </p>
              </section>

              <section>
                <h3>Houses</h3>
                <p>
                  Houses bring more workers, and workers shelter in the nearest one during raids. Houses
                  unlock after you have held off a number of raids;
                  the House button shows how many.
                </p>
              </section>

              <section>
                <h3>Deterministic simulation</h3>
                <p>
                  For the curious: the same start and the same moves always lead to the same game. A
                  saved game is stored as your moves and played again when you resume. The seed and
                  checksum below the game identify a run.
                </p>
              </section>
            </div>
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
