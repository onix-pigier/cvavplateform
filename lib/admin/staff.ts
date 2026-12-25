import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { StaffAccountState } from "@/app/admin/acces/actions";
import { hashPassword, type SessionPayload } from "@/lib/auth";
import { adminRoleLabels, type AdminContext } from "@/lib/admin/context";
import { getPersonRecord, getPersonScopeTargets } from "@/lib/admin/portal-data";
import { GOOGLE_PROVIDER, STAFF_ROLES, outranksRole } from "@/lib/google-auth/policy";
import { createInvitation } from "@/lib/google-auth/invitations";
import { hasRecentAuthentication, REAUTH_MESSAGE } from "@/lib/session-store";
import { createNumberedAccount, findSamePeople } from "@/lib/members/enrollment";
import { fieldErrorsOf, identitySchema, optionalEmail } from "@/lib/members/identity";
import { stripDeaneryPrefix } from "@/lib/portal/directory";
import { prisma } from "@/lib/prisma";
import { placeId } from "@/modules/organisation/schema";
import { withSerializationRetry } from "@/modules/requests/serialization-retry";

// Comptes de l'encadrement (cadrage V1, section 4, « Qui nomme qui »).

type Assignment = { scopeType: string; scopeId: string | null; role: { code: string } };

const LISTED_ROLES = [...STAFF_ROLES, "CHEF"];
const notEnded = (now = new Date()) => ({ OR: [{ endDate: null }, { endDate: { gt: now } }] });
const placeKey = (scopeType: string, scopeId: string | null) => `${scopeType}:${scopeId}`;

/** Nom affiché de chaque lieu ; une section porte le nom de sa paroisse. */
async function placeLabels(places: { scopeType: string; scopeId: string | null }[]) {
  const ids = (scopeType: string) => [...new Set(places.flatMap((place) => place.scopeType === scopeType && place.scopeId ? [place.scopeId] : []))];
  const parish = { select: { name: true, ville: { select: { name: true } }, _count: { select: { sections: { where: { isActive: true } } } } } };
  const [dioceses, deaneries, parishes, sections] = await Promise.all([
    prisma.diocese.findMany({ where: { id: { in: ids("DIOCESE") } }, select: { id: true, name: true } }),
    prisma.doyenne.findMany({ where: { id: { in: ids("DOYENNE") } }, select: { id: true, name: true } }),
    prisma.paroisse.findMany({ where: { id: { in: ids("PAROISSE") } }, select: { id: true, ...parish.select } }),
    prisma.section.findMany({ where: { id: { in: ids("SECTION") } }, select: { id: true, name: true, paroisse: parish } }),
  ]);
  const parishName = (item: { name: string; ville: { name: string } }) => `${item.name} (${item.ville.name})`;
  return new Map([
    ...dioceses.map((item) => [placeKey("DIOCESE", item.id), item.name] as const),
    ...deaneries.map((item) => [placeKey("DOYENNE", item.id), `Doyenné ${stripDeaneryPrefix(item.name)}`] as const),
    ...parishes.map((item) => [placeKey("PAROISSE", item.id), parishName(item)] as const),
    ...sections.map((item) => [placeKey("SECTION", item.id), item.paroisse._count.sections > 1 ? `${parishName(item.paroisse)}, ${item.name}` : parishName(item.paroisse)] as const),
  ]);
}

/** Lieux possibles pour chaque rôle attribuable, dans le périmètre de l'auteur. */
export async function getAssignablePlaces(context: AdminContext): Promise<Record<string, { id: string; label: string }[]>> {
  if (!context.assignableRoles.length) return {};
  const [targets, roles] = await Promise.all([
    getPersonScopeTargets(context),
    prisma.role.findMany({ where: { code: { in: context.assignableRoles } }, select: { code: true, scopeType: true } }),
  ]);
  const labels = await placeLabels(targets);
  return Object.fromEntries(roles.map(({ code, scopeType }) => [code, targets
    .filter((target) => target.scopeType === scopeType)
    .map((target) => ({ id: target.scopeId, label: labels.get(placeKey(scopeType, target.scopeId)) ?? "" }))
    .sort((a, b) => a.label.localeCompare(b.label, "fr"))]));
}

/** L'auteur domine-t-il TOUS les rôles du compte, chacun dans son périmètre ? Donner ou retirer un rôle l'exige. */
function dominates(context: AdminContext, reachable: ReadonlySet<string>, assignments: Assignment[]) {
  return assignments.every(({ role, scopeType, scopeId }) => outranksRole(context.assignment.roleCode, role.code)
    && (context.isDiocesanAdmin || scopeType === "SELF" || reachable.has(placeKey(scopeType, scopeId))));
}

const reachablePlaces = async (context: AdminContext) => new Set((await getPersonScopeTargets(context)).map((target) => placeKey(target.scopeType, target.scopeId)));

export type StaffRow = { userRoleId: string; personId: string; name: string; username: string; roleCode: string; place: string; canRemove: boolean };

/** Encadrement du périmètre, un rôle par ligne. */
export async function listStaff(context: AdminContext, query?: string): Promise<StaffRow[]> {
  if (!context.assignableRoles.length) return [];
  const targets = await getPersonScopeTargets(context);
  const reachable = new Set(targets.map((target) => placeKey(target.scopeType, target.scopeId)));
  const words = query?.trim().slice(0, 80).split(/\s+/).filter(Boolean) ?? [];
  const contains = (word: string) => ({ contains: word, mode: "insensitive" as const });
  const rows = await prisma.userRole.findMany({
    where: {
      role: { code: { in: LISTED_ROLES } },
      AND: [notEnded(), ...(context.isDiocesanAdmin ? [] : [{ OR: targets }])],
      account: { AND: words.map((word) => ({ OR: [{ username: contains(word) }, { person: { firstName: contains(word) } }, { person: { lastName: contains(word) } }] })) },
    },
    orderBy: [{ account: { person: { lastName: "asc" } } }, { account: { person: { firstName: "asc" } } }, { startDate: "asc" }],
    select: {
      id: true, scopeType: true, scopeId: true, role: { select: { code: true } },
      account: { select: { username: true, person: { select: { id: true, firstName: true, lastName: true } }, userRoles: { where: notEnded(), select: { scopeType: true, scopeId: true, role: { select: { code: true } } } } } },
    },
  });
  const labels = await placeLabels(rows);
  return rows.map(({ id, scopeType, scopeId, role, account }) => ({
    userRoleId: id,
    personId: account.person.id,
    name: `${account.person.firstName} ${account.person.lastName}`,
    username: account.username,
    roleCode: role.code,
    place: labels.get(placeKey(scopeType, scopeId)) ?? (scopeType === "DIOCESE" ? "Diocèse" : "Lieu non précisé"),
    canRemove: account.person.id !== context.personId && context.assignableRoles.includes(role.code) && dominates(context, reachable, account.userRoles),
  }));
}

const targetSchema = z.object({
  personId: z.preprocess((value) => value || undefined, z.string().max(200).optional()),
  targetRole: z.string({ error: "Choisissez un rôle." }).min(1, "Choisissez un rôle."),
  targetScopeId: placeId("Choisissez un lieu."),
  googleEmail: optionalEmail,
});

const refuse = (message: string, fieldErrors?: Record<string, string>): StaffAccountState => ({ status: "error", message, fieldErrors });
const CHECK_FIELDS = "Vérifiez les champs signalés.";
const NOT_YOURS = "Vous ne pouvez pas modifier les rôles de ce compte.";

/** Crée un compte d'encadrement, ou donne un rôle de plus à une personne déjà enregistrée. */
export async function createStaffAccount(session: SessionPayload, context: AdminContext, raw: Record<string, unknown>, ipAddress: string | null): Promise<StaffAccountState> {
  const target = targetSchema.safeParse(raw);
  const identity = raw.personId ? null : identitySchema.safeParse(raw);
  if (!target.success || (identity && !identity.success)) {
    return refuse(CHECK_FIELDS, { ...(identity?.error ? fieldErrorsOf(identity.error) : {}), ...(target.error ? fieldErrorsOf(target.error) : {}) });
  }
  const { personId, targetRole, targetScopeId, googleEmail } = target.data;
  if (!context.assignableRoles.includes(targetRole)) return refuse("Vous ne pouvez pas donner ce rôle.", { targetRole: "Choisissez un rôle de la liste." });
  const place = (await getAssignablePlaces(context))[targetRole]?.find((item) => item.id === targetScopeId);
  if (!place) return refuse(CHECK_FIELDS, { targetScopeId: "Choisissez un lieu qui dépend de vous." });
  // Avant toute écriture : sinon le compte serait créé sans son lien d'invitation.
  if (googleEmail && !(await hasRecentAuthentication(session.sessionId))) return { ...refuse(REAUTH_MESSAGE), reauth: true };
  if (personId === session.personId) return refuse("Vous ne pouvez pas vous donner un rôle à vous-même.");
  if (personId && !(await getPersonRecord(context, personId))) return refuse("Cette personne ne fait pas partie des membres que vous gérez.");

  const reachable = await reachablePlaces(context);
  const temporaryPassword = randomBytes(18).toString("base64url");
  const passwordHash = await hashPassword(temporaryPassword);
  const result = await withSerializationRetry(() => prisma.$transaction(async (tx) => {
    const role = await tx.role.findUniqueOrThrow({ where: { code: targetRole }, select: { id: true, scopeType: true } });
    const existing = personId ? await tx.person.findUnique({
      where: { id: personId },
      select: {
        firstName: true, lastName: true, status: true,
        memberships: { where: { isActive: true }, select: { paroisseId: true } },
        account: { select: { id: true, username: true, status: true, authIdentities: { where: { provider: GOOGLE_PROVIDER }, select: { id: true } }, userRoles: { where: notEnded(), select: { scopeType: true, scopeId: true, role: { select: { code: true } } } } } },
      },
    }) : null;
    if (personId && existing?.status !== "ACTIVE") return refuse("Cette fiche n’est pas active.");
    // Un lien d'invitation ouvre tout le compte : la personne ne doit relever de personne d'autre.
    if (!context.isDiocesanAdmin && existing?.memberships.some(({ paroisseId }) => !context.parishIds.includes(paroisseId))) return refuse("Cette personne est membre d’une paroisse qui ne dépend pas de vous. Voyez avec le diocèse.");
    let account = existing?.account ?? null;
    if (account) {
      if (account.status !== "ACTIVE") return refuse("Le compte de cette personne est suspendu.");
      if (!dominates(context, reachable, account.userRoles)) return refuse(NOT_YOURS);
      if (account.userRoles.some((item) => item.role.code === targetRole && item.scopeType === role.scopeType && item.scopeId === targetScopeId)) return refuse("Cette personne a déjà ce rôle à cet endroit.");
      if (googleEmail && account.authIdentities.length) return refuse(CHECK_FIELDS, { googleEmail: "Ce compte est déjà lié à Google : laissez ce champ vide." });
    }
    const person = existing ?? identity!.data!;
    let holderId = personId;
    if (!holderId) {
      if ((await findSamePeople(tx, identity!.data!)).length) return refuse("Cette personne est déjà enregistrée. Cherchez-la parmi les membres, ou voyez avec le diocèse si elle n’y est pas.");
      const { firstName, lastName, birthDate, sex, phone, email } = identity!.data!;
      holderId = (await tx.person.create({ data: { firstName, lastName, birthDate, sex, phone: phone ?? null, email: email ?? null }, select: { id: true } })).id;
      // Garde la fiche visible à cet endroit même si le rôle est retiré plus tard.
      await tx.personRegistryEntry.create({ data: { personId: holderId, scopeType: role.scopeType, scopeId: targetScopeId, createdByAccountId: session.accountId } });
    }
    const isNew = !account;
    const { id: accountId, username } = account ?? await createNumberedAccount(tx, holderId, passwordHash);
    const userRole = await tx.userRole.create({ data: { accountId, roleId: role.id, scopeType: role.scopeType, scopeId: targetScopeId }, select: { id: true } });
    // Les durées de session dépendent des rôles : la personne se reconnecte avec le nouveau.
    if (!isNew) await tx.session.updateMany({ where: { accountId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: "ROLE_CHANGED" } });
    await tx.auditLog.create({ data: {
      accountId: session.accountId, action: isNew ? "CREATE_STAFF_ACCOUNT" : "ASSIGN_STAFF_ROLE", entityType: "ACCOUNT", entityId: accountId,
      after: { userRoleId: userRole.id, personId: holderId, role: targetRole, scopeType: role.scopeType, scopeId: targetScopeId, by: context.assignment.roleCode }, ipAddress,
    } });
    return { accountId, username, isNew, name: `${person.firstName} ${person.lastName}` };
  }, { isolationLevel: "Serializable" }));
  if ("status" in result) return result;

  const invitation = googleEmail ? await createInvitation(session, context.assignment, result.accountId, googleEmail) : null;
  return {
    status: "success",
    message: invitation && !invitation.ok ? `Le rôle est donné, mais le lien d’invitation n’a pas été créé : ${invitation.error}` : `${result.name} a maintenant le rôle « ${adminRoleLabels[targetRole]} » : ${place.label}.`,
    created: { name: result.name, username: result.username, ...(result.isNew ? { temporaryPassword } : {}), ...(invitation?.ok ? { invitationUrl: invitation.url } : {}) },
  };
}

/** Retire un rôle : sessions fermées, invitations et accès de secours devenus sans objet révoqués. */
export async function removeStaffRole(session: SessionPayload, context: AdminContext, userRoleId: string, ipAddress: string | null): Promise<StaffAccountState> {
  const reachable = await reachablePlaces(context);
  return withSerializationRetry(() => prisma.$transaction(async (tx): Promise<StaffAccountState> => {
    const now = new Date();
    const userRole = await tx.userRole.findFirst({
      where: { id: userRoleId, ...notEnded(now) },
      select: { accountId: true, scopeType: true, scopeId: true, role: { select: { code: true } }, account: { select: { person: { select: { firstName: true, lastName: true } }, userRoles: { where: notEnded(now), select: { id: true, scopeType: true, scopeId: true, role: { select: { code: true } } } } } } },
    });
    if (!userRole) return refuse("Ce rôle est déjà retiré. Actualisez la page.");
    if (userRole.accountId === session.accountId) return refuse("Vous ne pouvez pas retirer vos propres rôles.");
    if (!context.assignableRoles.includes(userRole.role.code) || !dominates(context, reachable, userRole.account.userRoles)) return refuse(NOT_YOURS);

    await tx.userRole.update({ where: { id: userRoleId }, data: { endDate: now } });
    const { accountId } = userRole;
    const remaining = userRole.account.userRoles.filter(({ id }) => id !== userRoleId).map(({ role }) => role.code);
    await tx.session.updateMany({ where: { accountId, revokedAt: null }, data: { revokedAt: now, revokedReason: "ROLE_REMOVED" } });
    const invitations = remaining.some((code) => LISTED_ROLES.includes(code)) ? { count: 0 }
      : await tx.accountInvitation.updateMany({ where: { accountId, consumedAt: null, revokedAt: null }, data: { revokedAt: now } });
    const recoveries = remaining.includes("CHEF") ? { count: 0 }
      : await tx.recoveryAccess.updateMany({ where: { accountId, revokedAt: null }, data: { revokedAt: now, revokedReason: "NO_LONGER_CHEF" } });
    await tx.auditLog.create({ data: {
      accountId: session.accountId, action: "REMOVE_STAFF_ROLE", entityType: "ACCOUNT", entityId: accountId,
      before: { userRoleId, role: userRole.role.code, scopeType: userRole.scopeType, scopeId: userRole.scopeId },
      after: { endDate: now.toISOString(), invitationsRevoked: invitations.count, recoveryAccessesRevoked: recoveries.count, by: context.assignment.roleCode }, ipAddress,
    } });
    const { firstName, lastName } = userRole.account.person;
    return { status: "success", message: `Le rôle « ${adminRoleLabels[userRole.role.code]} » de ${firstName} ${lastName} est retiré.` };
  }, { isolationLevel: "Serializable" }));
}
