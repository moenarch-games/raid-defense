import { useTranslation } from "@moritzbrantner/i18n/react";

type SessionEvidenceProps = {
  seed: string;
  gridWidth: number;
  gridHeight: number;
  contractVersion: number;
  projectiles: number;
  checksum: string;
};

/** Footer evidence binding the visible game to its deterministic seed, contract and checksum. */
export function SessionEvidence({
  seed,
  gridWidth,
  gridHeight,
  contractVersion,
  projectiles,
  checksum,
}: SessionEvidenceProps) {
  const { t } = useTranslation();
  return (
    <footer className="evidence-line">
      <span>{t("play.evidence.seed", { value: seed })}</span>
      <span>{t("play.evidence.map", { width: gridWidth, height: gridHeight })}</span>
      <span>{t("play.evidence.contract", { value: contractVersion })}</span>
      <span data-testid="projectile-count">
        {t("play.evidence.projectiles", { value: projectiles })}
      </span>
      <span data-testid="checksum">{t("play.evidence.checksum", { value: checksum })}</span>
    </footer>
  );
}
