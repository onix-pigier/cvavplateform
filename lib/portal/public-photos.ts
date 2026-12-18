import type { DataConfidence } from "@/lib/generated/prisma/enums";

/**
 * Photos publiques fournies par l'équipe, associées uniquement lorsque le
 * nom du fichier correspond sans ambiguïté à une entrée du seed.
 */
const parishCoverById: Record<string, string> = {
  "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi": "Cathédrale Christ-Roi — Daloa.jpg",
  "paroisse-doyenne-mgr-alphonse-kirmann-saint-marc-des-belles-cotes": "Saint-Marc des Belles-Côtes.jpg",
  "paroisse-doyenne-mgr-alphonse-kirmann-saint-jean-paul-ii-huberson": "Saint-Jean-Paul II Huberson — Daloa.jpg",
  "paroisse-doyenne-mgr-alphonse-kirmann-saint-joseph-de-belleville": "Saint-Joseph Charpentier de Belleville — Daloa.png",
  "paroisse-doyenne-mgr-alphonse-kirmann-saint-bernard": "Saint-Bernard — Gboguhé.jpg",
  "paroisse-doyenne-louis-ble-sainte-helene-tazibouo-ii": "Nôtre Dame du Rosaire — Tazibouo II.jpg",
  "paroisse-doyenne-louis-ble-saint-joseph-mukasa-labia": "Saint-Joseph Mukasa Labia.jpg",
  "paroisse-doyenne-louis-ble-sainte-therese-abattoir-ii": "Sainte-Thérèse De l'Enfant Jésus.jpg",
  "paroisse-doyenne-louis-ble-sainte-rita-ancien-corridor-issia": "Sainte Rita.jpg",
  "paroisse-doyenne-pere-paul-pageaud-notre-dame-de-lourdes": "Notre-Dame de Lourdes Issia.jpg",
  "paroisse-doyenne-pere-paul-pageaud-saint-kizito": "Saint-Kizito Issia.jpg",
  "paroisse-doyenne-pere-paul-pageaud-saint-jacques": "Saint-Jacques Saïoua.jpg",
  "paroisse-doyenne-jean-paul-benoit-sainte-marie-mere-de-dieu": "Sainte-Marie Mère de Dieu Daloa.jpg",
  "paroisse-doyenne-jean-paul-benoit-saint-martin": "Saint-Martin Daloa.jpg",
  "paroisse-doyenne-jean-paul-benoit-saint-luc": "Saint-Luc  Daloa.png",
  "paroisse-doyenne-mgr-maurice-konan-kouassi-saint-augustin": "Saint-Augustin Bouaflé.jpg",
  "paroisse-doyenne-mgr-maurice-konan-kouassi-divine-misericorde": "Divine Miséricorde Bouaflé.jpg",
  "paroisse-doyenne-mgr-pierre-marie-coty-saint-michel-archange": "Saint-Michel-Archange Sinfra.jpg",
};

const deaneryPortraitById: Record<string, { file: string; subject: string }> = {
  "doyenne-doyenne-mgr-alphonse-kirmann": { file: "Mgr Alphonse Kirmann.jpeg", subject: "Mgr Alphonse Kirmann" },
  "doyenne-doyenne-mgr-maurice-konan-kouassi": { file: "Mgr Maurice Konan Kouassi.jpeg", subject: "Mgr Maurice Konan Kouassi" },
  "doyenne-doyenne-mgr-pierre-rouanet": { file: "Mgr Pierre Rouanet.jpeg", subject: "Mgr Pierre Rouanet" },
  "doyenne-doyenne-mgr-pierre-marie-coty": { file: "Mgr Pierre-Marie Coty.jpeg", subject: "Mgr Pierre-Marie Coty" },
};

/**
 * Portraits des responsables, publiés seulement avec leur autorisation.
 * Aucun n'est fourni pour l'instant : la fiche affiche les initiales sans
 * demander de fichier. Ajouter ici `idPersonne: "fichier.webp"` quand un
 * portrait autorisé est déposé dans `public/assets/public/responsables/`.
 */
const leaderPortraitById: Record<string, string> = {};

function assetPath(directory: string, filename: string) {
  return `${directory}/${filename.split("/").map(encodeURIComponent).join("/")}`;
}

export function getParishCoverPhoto(parishId: string) {
  const filename = parishCoverById[parishId];
  return filename ? assetPath("/assets/public/paroisse", filename) : null;
}

export function getLeaderPortrait(personId: string) {
  const filename = leaderPortraitById[personId];
  return filename ? assetPath("/assets/public/responsables", filename) : null;
}

export function getDeaneryPortrait(doyenneId: string) {
  const portrait = deaneryPortraitById[doyenneId];
  return portrait
    ? { ...portrait, src: assetPath("/assets/public/doyenne", portrait.file) }
    : null;
}

/** `subject` : nom du patron (portrait) ou de la paroisse (église), pour une légende qui ne répète pas `alt`. */
export type DeaneryCover = { src: string; kind: "portrait" | "eglise"; alt: string; subject: string };
export type DeaneryCoverParish = { id: string; name: string; confidence: DataConfidence; villeName?: string };

const confidenceRank: Record<DataConfidence, number> = {
  CONFIRMED_CURRENT: 0,
  OFFICIAL_HISTORICAL: 1,
  HISTORICAL_TO_VERIFY: 2,
  TO_DOCUMENT: 3,
};

/**
 * Couverture d'un doyenné : le portrait de son patron s'il existe, sinon la
 * photo d'église d'une de ses paroisses (la mieux documentée d'abord), sinon null.
 */
export function getDeaneryCover(doyenneId: string, parishes: readonly DeaneryCoverParish[]): DeaneryCover | null {
  const portrait = getDeaneryPortrait(doyenneId);
  if (portrait) return { src: portrait.src, kind: "portrait", alt: `Portrait de ${portrait.subject}`, subject: portrait.subject };

  const parish = parishes
    .filter((candidate) => parishCoverById[candidate.id])
    .sort((a, b) => confidenceRank[a.confidence] - confidenceRank[b.confidence] || a.name.localeCompare(b.name, "fr"))[0];
  if (!parish) return null;

  const src = getParishCoverPhoto(parish.id)!;
  const place = parish.villeName ? ` (${parish.villeName})` : "";
  return { src, kind: "eglise", alt: `Église de la paroisse ${parish.name}${place}`, subject: parish.name };
}
