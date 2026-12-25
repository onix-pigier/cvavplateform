import "server-only";
import type { GoogleSettingsState } from "@/app/admin/acces/actions";
import type { SessionPayload } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { GOOGLE_PROVIDER, STAFF_ROLES, isGoogleDomainAllowed, parseDomains } from "@/lib/google-auth/policy";
import { googleConfig } from "@/lib/google-auth/server";
import { hasRecentAuthentication, REAUTH_MESSAGE } from "@/lib/session-store";

const settingsSelect = { allowedGoogleDomains: true, googleDomainRoles: true, staffPasswordLoginDisabled: true } as const;
const unset = { allowedGoogleDomains: [] as string[], googleDomainRoles: [] as string[], staffPasswordLoginDisabled: false };

/** Comptes d'encadrement qui n'ont que leur mot de passe : l'interdire les mettrait dehors. */
function countUnlinkedStaff() {
  return prisma.account.count({ where: {
    status: "ACTIVE", person: { status: "ACTIVE" },
    userRoles: { some: { role: { code: { in: [...STAFF_ROLES] } }, OR: [{ endDate: null }, { endDate: { gte: new Date() } }] } },
    authIdentities: { none: { provider: GOOGLE_PROVIDER } },
  } });
}

/**
 * Encadrement déjà lié à Google que la nouvelle règle de domaine refuserait :
 * son adresse Google n'est plus acceptée pour sa fonction. Le mot de passe lui
 * étant aussi refusé (compte lié), il n'aurait plus aucune issue. On exclut
 * `exceptAccountId` (le compte de l'auteur, déjà vérifié à part).
 */
async function countDomainLockedStaff(next: { allowedGoogleDomains: string[]; googleDomainRoles: string[] }, exceptAccountId: string) {
  if (!next.allowedGoogleDomains.length || !next.googleDomainRoles.length) return 0;
  const now = new Date();
  const linkedStaff = await prisma.account.findMany({
    where: {
      status: "ACTIVE", person: { status: "ACTIVE" }, id: { not: exceptAccountId },
      authIdentities: { some: { provider: GOOGLE_PROVIDER } },
      userRoles: { some: { role: { code: { in: next.googleDomainRoles } }, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] } },
    },
    select: {
      authIdentities: { where: { provider: GOOGLE_PROVIDER }, select: { emailAtLink: true } },
      userRoles: { where: { startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] }, select: { role: { select: { code: true } } } },
    },
  });
  return linkedStaff.filter((account) => {
    const email = account.authIdentities[0]?.emailAtLink;
    const roles = account.userRoles.map(({ role }) => ({ roleCode: role.code }));
    return email !== undefined && !isGoogleDomainAllowed(email, roles, next);
  }).length;
}

export async function getGoogleSettings(dioceseId: string) {
  const [settings, unlinkedStaff] = await Promise.all([
    prisma.dioceseSettings.findUnique({ where: { dioceseId }, select: settingsSelect }),
    countUnlinkedStaff(),
  ]);
  return { ...(settings ?? unset), unlinkedStaff };
}

/** L'appelant a vérifié que la session agit comme administrateur de ce diocèse. */
export async function saveGoogleSettings(session: SessionPayload, dioceseId: string, input: { domains: string; roles: string[]; passwordDisabled: boolean }, ipAddress: string | null): Promise<GoogleSettingsState> {
  const refuse = (message: string, fieldErrors?: Record<string, string>): GoogleSettingsState => ({ status: "error", message, fieldErrors });
  if (!(await hasRecentAuthentication(session.sessionId))) return { ...refuse(REAUTH_MESSAGE), reauth: true };

  const domains = parseDomains(input.domains);
  if (!domains) return refuse("Vérifiez les champs signalés.", { domains: "Écrivez des domaines comme diocesedaloa.org, un par ligne, 20 au plus." });
  const roles = [...new Set(input.roles)].filter((code) => STAFF_ROLES.has(code));
  if (Boolean(domains.length) !== Boolean(roles.length)) return refuse("Indiquez à la fois les domaines et les rôles concernés, ou laissez les deux vides.");
  const next = { allowedGoogleDomains: domains, googleDomainRoles: roles, staffPasswordLoginDisabled: input.passwordDisabled };

  const [before, own] = await Promise.all([
    prisma.dioceseSettings.findUnique({ where: { dioceseId }, select: settingsSelect }),
    prisma.authIdentity.findUnique({ where: { accountId_provider: { accountId: session.accountId, provider: GOOGLE_PROVIDER } }, select: { emailAtLink: true } }),
  ]);
  if (own && !isGoogleDomainAllowed(own.emailAtLink, session.roles, next)) return refuse("Avec ce réglage, votre propre compte Google serait refusé. Ajoutez son domaine, ou retirez votre rôle de la liste.");
  const locked = await countDomainLockedStaff(next, session.accountId);
  if (locked) return refuse(`${locked} ${locked > 1 ? "comptes d’encadrement sont déjà liés" : "compte d’encadrement est déjà lié"} à une adresse Google hors de ces domaines : ${locked > 1 ? "ils ne pourraient" : "il ne pourrait"} plus se connecter. Ajoutez leur domaine, ou retirez le rôle concerné de la liste.`);
  if (next.staffPasswordLoginDisabled && !before?.staffPasswordLoginDisabled) {
    const unlinked = await countUnlinkedStaff();
    if (unlinked) return refuse(`${unlinked} ${unlinked > 1 ? "comptes d’encadrement ne sont pas encore liés" : "compte d’encadrement n’est pas encore lié"} à Google : sans mot de passe, ${unlinked > 1 ? "ils ne pourraient" : "il ne pourrait"} plus se connecter. Invitez d’abord ces personnes.`);
    if (!googleConfig()) return refuse("La connexion Google n’est pas configurée sur le serveur : le mot de passe reste nécessaire.");
  }

  await prisma.$transaction(async (tx) => {
    const { id } = await tx.dioceseSettings.upsert({ where: { dioceseId }, create: { dioceseId, ...next }, update: next, select: { id: true } });
    await tx.auditLog.create({ data: { accountId: session.accountId, action: "UPDATE_GOOGLE_SETTINGS", entityType: "DIOCESE_SETTINGS", entityId: id, before: before ?? unset, after: next, ipAddress } });
  });
  return { status: "success", message: "Règles de connexion enregistrées." };
}
