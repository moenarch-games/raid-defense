import { useLocale, useTranslation } from "@moritzbrantner/i18n/react";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { guideTexts, type GuideSection as GuideSectionTexts } from "./guideTexts";
import type { AppLocale } from "./translations";
import "./GameWiki.css";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function GuideSection({ section }: { section: GuideSectionTexts }) {
  return (
    <section>
      <h3>{section.title}</h3>
      {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      {section.steps ? (
        <ol>
          {section.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ) : null}
      {section.terms ? (
        <dl>
          {section.terms.map(({ term, text }) => (
            <Fragment key={term}>
              <dt>{term}</dt>
              <dd>{text}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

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
  const { t } = useTranslation();
  const { locale } = useLocale<AppLocale>();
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
                <h2 id="wiki-title">{t("guide.title")}</h2>
                {onOpenChange ? <p>{t("guide.paused")}</p> : null}
              </div>
              <button
                className="wiki-close"
                type="button"
                onClick={() => setOpen(false)}
                autoFocus
                aria-label={t("guide.closeLabel")}
                data-testid="close-wiki"
              >
                {t("guide.close")}
              </button>
            </header>

            <div className="wiki-content">
              {guideTexts[locale].sections.map((section) => (
                <GuideSection key={section.title} section={section} />
              ))}
            </div>
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
