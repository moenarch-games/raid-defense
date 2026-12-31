import { useTranslation } from "@moritzbrantner/i18n/react";
import { Component, type ReactNode } from "react";
import { Valley } from "./Valley";

export const REPOSITORY_URL = "https://github.com/moenarch-games/raid-defense";

/** Shown while the simulation starts; looks like the static loading screen in index.html. */
export function LoadingScreen({ message }: { message: string }) {
  return (
    <main className="boot-screen" data-testid="loading-state">
      <h1>Raid Defense</h1>
      <p role="status">{message}</p>
      <div className="boot-bar" aria-hidden="true" />
    </main>
  );
}

/** A full-page message for a game that cannot start or go on: what happened and what to do. */
export function MessageScreen({
  title,
  body,
  detail,
  testId,
  children,
}: {
  title: string;
  body: string;
  /** The technical error text, kept out of the way for a bug report. */
  detail?: string;
  testId?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <main className="front-door-shell" data-testid={testId}>
      <Valley />
      <section className="start-menu" role="alert">
        <span className="menu-kicker">Raid Defense</span>
        <h1 className="message-title">{title}</h1>
        <p className="menu-copy">{body}</p>
        <div className="menu-actions">{children}</div>
        {detail ? (
          <details className="error-details">
            <summary>{t("problem.details")}</summary>
            <p>{detail}</p>
            <a href={`${REPOSITORY_URL}/issues`}>{t("problem.report")}</a>
          </details>
        ) : null}
      </section>
    </main>
  );
}

export function ReloadButton() {
  const { t } = useTranslation();
  return (
    <button type="button" className="menu-button primary" onClick={() => window.location.reload()}>
      {t("problem.reload")}
    </button>
  );
}

function CrashScreen({ detail }: { detail: string }) {
  const { t } = useTranslation();
  return (
    <MessageScreen
      title={t("problem.crash.title")}
      body={t("problem.crash.body")}
      detail={detail}
      testId="crash-screen"
    >
      <ReloadButton />
    </MessageScreen>
  );
}

/** Keeps a rendering error from leaving an empty page. */
export class CrashBoundary extends Component<{ children: ReactNode }, { detail: string | null }> {
  state = { detail: null };

  static getDerivedStateFromError(error: unknown) {
    return { detail: error instanceof Error ? error.message : String(error) };
  }

  render() {
    return this.state.detail === null ? (
      this.props.children
    ) : (
      <CrashScreen detail={this.state.detail} />
    );
  }
}
