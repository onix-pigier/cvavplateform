import type { DataConfidence } from "@/lib/generated/prisma/client";

/** Année de la dernière campagne de confirmation des paroisses (niveau CONFIRMED_CURRENT). */
export const CONFIRMATION_YEAR = 2026;

/** Libellés publics des niveaux de vérification d'une paroisse. */
export const confidenceLabels: Record<DataConfidence, string> = {
  CONFIRMED_CURRENT: `Confirmé ${CONFIRMATION_YEAR}`,
  OFFICIAL_HISTORICAL: "Document officiel historique",
  HISTORICAL_TO_VERIFY: "Historique à recouper",
  TO_DOCUMENT: "À documenter",
};

/** Couleur de la pastille associée à chaque niveau (tokens du portail). */
export const confidenceDotClass: Record<DataConfidence, string> = {
  CONFIRMED_CURRENT: "bg-feuille-600",
  OFFICIAL_HISTORICAL: "bg-marine-700",
  HISTORICAL_TO_VERIFY: "bg-laterite-700",
  TO_DOCUMENT: "bg-caramel-400",
};

const badgeClass: Record<DataConfidence, string> = {
  CONFIRMED_CURRENT: "bg-emerald-50 text-emerald-800",
  OFFICIAL_HISTORICAL: "bg-blue-50 text-blue-800",
  HISTORICAL_TO_VERIFY: "bg-amber-50 text-amber-900",
  TO_DOCUMENT: "bg-slate-100 text-slate-700",
};

export function ConfidenceBadge({ confidence }: { confidence: DataConfidence }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${badgeClass[confidence]}`}>{confidenceLabels[confidence]}</span>;
}
