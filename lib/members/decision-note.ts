// Règle du motif de décision d'une pré-inscription, partagée client/serveur.
// Pas de dépendance (ni zod ni serveur) : importable depuis un composant client.

export const NOTE_MIN_LENGTH = 5;
export const NOTE_MAX_LENGTH = 500;

/** Motif obligatoire pour tout refus et pour toute décision sur un dossier en arbitrage. */
export function isNoteRequired(decision: string, isArbitration: boolean): boolean {
  return decision === "REJECT" || isArbitration;
}

/** Message d'erreur français, ou null si le motif convient. */
export function decisionNoteError(note: string | null | undefined, decision: string, isArbitration: boolean): string | null {
  const length = (note ?? "").trim().length;
  if (length > NOTE_MAX_LENGTH) return `Le motif ne peut pas dépasser ${NOTE_MAX_LENGTH} caractères.`;
  if (isNoteRequired(decision, isArbitration) && length < NOTE_MIN_LENGTH) {
    return decision === "REJECT"
      ? `Indiquez le motif du refus (au moins ${NOTE_MIN_LENGTH} caractères).`
      : `Indiquez le motif de la décision d’arbitrage (au moins ${NOTE_MIN_LENGTH} caractères).`;
  }
  return null;
}
