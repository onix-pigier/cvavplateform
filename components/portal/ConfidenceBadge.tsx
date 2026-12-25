import type { DataConfidence } from "@/lib/generated/prisma/client";

/** Niveau de vérification d'une paroisse : montré dans le panel seulement, plus sur le portail public. */
export const confidenceLabels: Record<DataConfidence, string> = {
  CONFIRMED_CURRENT: "Confirmé 2026",
  OFFICIAL_HISTORICAL: "Document officiel historique",
  HISTORICAL_TO_VERIFY: "Historique à recouper",
  TO_DOCUMENT: "À documenter",
};
