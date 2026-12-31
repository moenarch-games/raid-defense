import { Component, type ReactNode, useEffect, useState } from "react";

/** Shows its fallback when a kit cannot be loaded, for example when `bun run assets` was not run. */
export class KitBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Milliseconds a kit may take before stand-ins for it appear. */
const PATIENCE = 2500;

/** Shows its content only after a while: on most connections the real models are there before. */
export function Later({ children }: { children: ReactNode }) {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), PATIENCE);
    return () => clearTimeout(timer);
  }, []);
  return waited ? children : null;
}
