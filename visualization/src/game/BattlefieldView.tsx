import { useTranslation } from "@moritzbrantner/i18n/react";
import { Component, type ReactNode } from "react";
import { ReloadButton } from "../MessageScreen";

function ViewMessage({ kind }: { kind: "lost" | "failed" }) {
  const { t } = useTranslation();
  return (
    <section className="battlefield-message" role="alert" data-testid={`view-${kind}`}>
      <h2>{t(`game.view.${kind}Title`)}</h2>
      <p>{t(`game.view.${kind}Body`)}</p>
      <div className="menu-actions">
        <ReloadButton />
      </div>
    </section>
  );
}

type BattlefieldViewProps = {
  /** Whether the browser has taken the WebGL context away. */
  lost: boolean;
  onFailed: () => void;
  children: ReactNode;
};

/** Holds the 3D world and says so when it cannot be drawn, instead of showing an empty field. */
export class BattlefieldView extends Component<BattlefieldViewProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("The battlefield could not be drawn", error);
    this.props.onFailed();
  }

  render() {
    if (this.state.failed) return <ViewMessage kind="failed" />;
    return (
      <>
        {this.props.children}
        {this.props.lost ? <ViewMessage kind="lost" /> : null}
      </>
    );
  }
}
