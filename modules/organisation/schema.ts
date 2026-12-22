import { z } from "zod";
import { normalizeSearchText } from "@/lib/portal/directory";

// Les identifiants du référentiel sont des slugs (seed) ou des uuid (ajouts).
export const placeId = (message = "Ce lieu est introuvable.") => z.string({ error: message }).trim().min(1, message).max(200, message);
const placeName = z.string({ error: "Indiquez un nom." }).trim().max(120, "Le nom ne peut pas dépasser 120 caractères.");
const NAME_TOO_SHORT = "Indiquez un nom d’au moins 2 caractères.";
const optionalText = (max: number) => z.preprocess(
  (value) => typeof value === "string" && !value.trim() ? undefined : value ?? undefined,
  z.string().trim().max(max, `Limitez ce champ à ${max} caractères.`).optional(),
);

/** « louis blé », « Doyenné Louis Blé » → nom enregistré avec un seul préfixe « Doyenné ». */
export function canonicalDeaneryName(name: string): string {
  return `Doyenné ${name.normalize("NFC").trim().replace(/^(doyenn[ée](\s+|$))+/i, "")}`.trim();
}

/** Deux lieux portent le même nom si seuls les accents, la casse ou la ponctuation changent. */
export function isSamePlaceName(a: string, b: string): boolean {
  return normalizeSearchText(a) === normalizeSearchText(b);
}

const deaneryName = placeName.transform(canonicalDeaneryName).pipe(z.string().min("Doyenné ".length + 2, NAME_TOO_SHORT));
const parishName = placeName.min(2, NAME_TOO_SHORT);

export const createDeanerySchema = z.object({ name: deaneryName });
export const updateDeanerySchema = createDeanerySchema.extend({ id: placeId("Ce doyenné est introuvable.") });

const parishFields = z.object({
  name: parishName,
  doyenneId: placeId("Choisissez un doyenné."),
  villeId: optionalText(200),
  villeName: optionalText(80),
  region: optionalText(80),
  address: optionalText(180),
});
const hasTown = (input: { villeId?: string; villeName?: string }) => Boolean(input.villeId || input.villeName);
const townRequired = { path: ["villeId"], message: "Choisissez une ville ou indiquez-en une nouvelle." };

export const createParishSchema = parishFields.refine(hasTown, townRequired);
export const updateParishSchema = parishFields.extend({ id: placeId("Cette paroisse est introuvable.") }).refine(hasTown, townRequired);

export type ParishInput = z.infer<typeof createParishSchema>;
