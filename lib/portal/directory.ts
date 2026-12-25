import type { DataConfidence } from "@/lib/generated/prisma/enums";
import { getDeaneryCover, type DeaneryCover } from "@/lib/portal/public-photos";

export type ConfidenceCounts = Record<DataConfidence, number>;

export type PublicDeanerySummary = {
  id: string;
  name: string;
  parishCount: number;
  villes: string[];
  confidenceCounts: ConfidenceCounts;
  cover: DeaneryCover | null;
};

export type PublicDirectorySummary = {
  doyennes: PublicDeanerySummary[];
  totals: { doyennes: number; paroisses: number; confidenceCounts: ConfidenceCounts };
};

export type DirectorySummarySource = {
  id: string;
  name: string;
  cover?: string | null;
  paroisses: { id: string; name: string; confidence: DataConfidence; ville: { name: string }; cover: string | null }[];
}[];

function emptyCounts(): ConfidenceCounts {
  return { CONFIRMED_CURRENT: 0, OFFICIAL_HISTORICAL: 0, HISTORICAL_TO_VERIFY: 0, TO_DOCUMENT: 0 };
}

/** Agrège l'annuaire sans équipes ni personnes : uniquement des noms de lieux et des comptes. */
export function summarizeDirectory(doyennes: DirectorySummarySource): PublicDirectorySummary {
  const totalCounts = emptyCounts();
  const summaries = doyennes.map((doyenne) => {
    const confidenceCounts = emptyCounts();
    for (const parish of doyenne.paroisses) {
      confidenceCounts[parish.confidence] += 1;
      totalCounts[parish.confidence] += 1;
    }
    const villes = [...new Set(doyenne.paroisses.map((parish) => parish.ville.name))].sort((a, b) => a.localeCompare(b, "fr"));
    const cover = getDeaneryCover(
      doyenne,
      doyenne.paroisses.map(({ ville, ...parish }) => ({ ...parish, villeName: ville.name })),
    );
    return { id: doyenne.id, name: doyenne.name, parishCount: doyenne.paroisses.length, villes, confidenceCounts, cover };
  });

  return {
    doyennes: summaries,
    totals: {
      doyennes: summaries.length,
      paroisses: summaries.reduce((sum, doyenne) => sum + doyenne.parishCount, 0),
      confidenceCounts: totalCounts,
    },
  };
}

/** « 1 paroisse », « 3 paroisses » (pluriel régulier en -s). */
export function plural(count: number, word: string): string {
  return `${count} ${word}${count > 1 ? "s" : ""}`;
}

const DEANERY_PREFIX = "Doyenné ";

/** « Doyenné Louis Blé » → « Louis Blé » ; un nom sans préfixe est rendu tel quel. */
export function stripDeaneryPrefix(name: string): string {
  return name.startsWith(DEANERY_PREFIX) ? name.slice(DEANERY_PREFIX.length) : name;
}

/** Minuscules, sans accents ni espaces superflus : « Bouaflé » et « BOUAFLE » se valent. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR")
    .replace(/œ/g, "oe")
    .replace(/[\s'’–—-]+/g, " ")
    .trim();
}

/** Vrai si la recherche correspond au nom de la paroisse, à sa ville ou à son doyenné. */
export function matchesDirectoryQuery(query: string, fields: { parish: string; ville: string; doyenne: string }): boolean {
  const needle = normalizeSearchText(query);
  if (!needle) return true;
  return normalizeSearchText(`${fields.parish} ${fields.ville} ${fields.doyenne}`).includes(needle);
}

/** « Marie Ange Kouamé » → « MK ». */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  return `${words[0]?.[0] ?? ""}${words.length > 1 ? words.at(-1)![0] : ""}`.toUpperCase();
}
