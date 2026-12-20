import { z } from "zod";
import { NOTE_MAX_LENGTH } from "./decision-note";
import { placeId } from "@/modules/organisation/schema";

// Règles pures de la file des pré-inscriptions (sans accès base), partagées par
// la page, l'action serveur et les tests unitaires.

export type RoleScope = { roleCode: string; scopeType: string; scopeId: string | null };

export function isDiocesanArbiter(roles: RoleScope[]) {
  return roles.some((role) => role.roleCode === "SUPER_ADMIN" && role.scopeType === "DIOCESE");
}

/** Doyennés administrés : leurs paroisses entrent dans le périmètre de décision. */
export function administeredDeaneryIds(roles: RoleScope[]) {
  return roles.filter((role) => role.roleCode === "ADMIN_DOYENNE" && role.scopeType === "DOYENNE" && role.scopeId).map((role) => role.scopeId as string);
}

export function administeredParishIds(roles: RoleScope[]) {
  return roles.filter((role) => role.roleCode === "ADMIN_PAROISSE" && role.scopeType === "PAROISSE" && role.scopeId).map((role) => role.scopeId as string);
}

/**
 * Décideur « paroissial » d'une demande : l'admin de la paroisse demandée ou
 * l'admin du doyenné qui contient cette paroisse. Le doyenné d'à côté n'a rien.
 */
export function canDecideForParish(roles: RoleScope[], parish: { id: string; doyenneId: string }) {
  return administeredParishIds(roles).includes(parish.id) || administeredDeaneryIds(roles).includes(parish.doyenneId);
}

const blankToUndefined = (value: unknown) => value == null || value === "" ? undefined : value;

// Le motif obligatoire dépend du statut de la demande : il est vérifié après
// son chargement, avec decisionNoteError (lib/members/decision-note.ts).
export const decisionSchema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(["APPROVE", "REJECT", "PROPOSE", "LINK_EXISTING", "CREATE_NEW"]),
  matchedPersonId: z.preprocess(blankToUndefined, z.string().uuid().optional()),
  sectionId: z.preprocess(blankToUndefined, placeId().optional()),
  teamId: z.preprocess(blankToUndefined, placeId().optional()),
  note: z.preprocess((value) => value ?? undefined, z.string().trim().max(NOTE_MAX_LENGTH, `Le motif ne peut pas dépasser ${NOTE_MAX_LENGTH} caractères.`).optional()),
});

/** Message à afficher pour une saisie invalide : précis pour le motif, générique sinon. */
export function decisionErrorMessage(error: z.ZodError) {
  const noteIssue = error.issues.find((issue) => issue.path[0] === "note");
  return noteIssue?.message ?? "Les informations de décision sont invalides. Actualisez la page.";
}

export type ApproverRole = { accountId: string; roleCode: string; scopeType: string; scopeId: string | null };

/**
 * Destinataires « nouvelle demande à traiter » d'une pré-inscription.
 * Arbitrage : seuls les SUPER_ADMIN diocésains, qui sont les seuls à pouvoir le
 * traiter. Sinon : admin de la paroisse, responsables d'une section de la paroisse et
 * admins du doyenné de la paroisse ; à défaut, le diocèse. Un compte n'apparaît qu'une fois.
 */
export function preRegistrationRecipients(
  approvers: ApproverRole[],
  parish: { id: string; doyenneId: string },
  parishSectionIds: ReadonlySet<string>,
  arbitration: boolean,
) {
  const diocesan = new Set(approvers.filter((role) => role.roleCode === "SUPER_ADMIN" && role.scopeType === "DIOCESE").map((role) => role.accountId));
  if (arbitration) return diocesan;
  const local = new Set(approvers.filter((role) =>
    (role.roleCode === "ADMIN_PAROISSE" && role.scopeType === "PAROISSE" && role.scopeId === parish.id)
    || (role.roleCode === "CHEF" && role.scopeType === "SECTION" && role.scopeId !== null && parishSectionIds.has(role.scopeId))
    || (role.roleCode === "ADMIN_DOYENNE" && role.scopeType === "DOYENNE" && role.scopeId === parish.doyenneId),
  ).map((role) => role.accountId));
  return local.size ? local : diocesan;
}
