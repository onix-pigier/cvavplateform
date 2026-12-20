import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { withSerializationRetry } from "@/modules/requests/serialization-retry";
import { isSamePlaceName, type ParishInput } from "./schema";

export type OrganisationRefusal = "DEANERY_EXISTS" | "PARISH_EXISTS" | "DEANERY_NOT_FOUND" | "TARGET_DEANERY_NOT_FOUND" | "PARISH_NOT_FOUND" | "TOWN_NOT_FOUND";
export class OrganisationRefusedError extends Error {
  constructor(readonly code: OrganisationRefusal) { super(code); }
}

/** Une paroisse enregistrée a toujours sa section CV-AV : elles sont créées ensemble. */
const PARISH_SECTION_NAME = "Section CV-AV";

export type OrganisationActor = { accountId: string; dioceseId: string; ipAddress: string | null };

export function listDoyennesByDiocese(dioceseId: string) {
  return prisma.doyenne.findMany({
    where: { dioceseId, isActive: true },
    include: { paroisses: { where: { isActive: true }, include: { ville: true } } },
    orderBy: { name: "asc" },
  });
}

// Sérialisable : deux ajouts simultanés du même nom ne passent pas tous les deux.
function transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
  return withSerializationRetry(() => prisma.$transaction(work, { isolationLevel: "Serializable" }));
}

async function assertDeaneryNameFree(tx: Prisma.TransactionClient, dioceseId: string, name: string, exceptId?: string) {
  const deaneries = await tx.doyenne.findMany({ where: { dioceseId, isActive: true, id: { not: exceptId } }, select: { name: true } });
  if (deaneries.some((deanery) => isSamePlaceName(deanery.name, name))) throw new OrganisationRefusedError("DEANERY_EXISTS");
}

export function createDeanery(actor: OrganisationActor, name: string) {
  return transaction(async (tx) => {
    await assertDeaneryNameFree(tx, actor.dioceseId, name);
    const deanery = await tx.doyenne.create({ data: { name, dioceseId: actor.dioceseId }, select: { id: true, name: true } });
    await tx.auditLog.create({ data: { accountId: actor.accountId, action: "CREATE_DEANERY", entityType: "DEANERY", entityId: deanery.id, after: { name }, ipAddress: actor.ipAddress } });
    return deanery;
  });
}

export function updateDeanery(actor: OrganisationActor, id: string, name: string) {
  return transaction(async (tx) => {
    const before = await tx.doyenne.findFirst({ where: { id, dioceseId: actor.dioceseId, isActive: true }, select: { name: true } });
    if (!before) throw new OrganisationRefusedError("DEANERY_NOT_FOUND");
    await assertDeaneryNameFree(tx, actor.dioceseId, name, id);
    const deanery = await tx.doyenne.update({ where: { id }, data: { name }, select: { id: true, name: true } });
    await tx.auditLog.create({ data: { accountId: actor.accountId, action: "UPDATE_DEANERY", entityType: "DEANERY", entityId: id, before, after: { name }, ipAddress: actor.ipAddress } });
    return deanery;
  });
}

/** Contrôle le doyenné, la ville et le nom, puis renvoie les valeurs à écrire. */
async function resolveParish(tx: Prisma.TransactionClient, dioceseId: string, input: ParishInput, exceptId?: string) {
  const deanery = await tx.doyenne.findFirst({ where: { id: input.doyenneId, dioceseId, isActive: true }, select: { id: true } });
  if (!deanery) throw new OrganisationRefusedError("TARGET_DEANERY_NOT_FOUND");
  const villeId = await resolveTown(tx, input);
  const parishes = await tx.paroisse.findMany({ where: { villeId, isActive: true, id: { not: exceptId } }, select: { name: true } });
  if (parishes.some((parish) => isSamePlaceName(parish.name, input.name))) throw new OrganisationRefusedError("PARISH_EXISTS");
  return { name: input.name, doyenneId: deanery.id, villeId, address: input.address ?? null };
}

// Une ville saisie l'emporte sur la liste, restée sur son ancienne valeur lors d'une correction.
async function resolveTown(tx: Prisma.TransactionClient, input: ParishInput) {
  const { villeId, villeName, region } = input;
  if (!villeName) {
    const town = villeId ? await tx.ville.findUnique({ where: { id: villeId }, select: { id: true } }) : null;
    if (!town) throw new OrganisationRefusedError("TOWN_NOT_FOUND");
    return town.id;
  }
  const towns = await tx.ville.findMany({ select: { id: true, name: true } });
  const known = towns.find((town) => isSamePlaceName(town.name, villeName));
  return known?.id ?? (await tx.ville.create({ data: { name: villeName, region: region ?? "À préciser" }, select: { id: true } })).id;
}

export function createParish(actor: OrganisationActor, input: ParishInput) {
  return transaction(async (tx) => {
    const data = await resolveParish(tx, actor.dioceseId, input);
    const now = new Date();
    const parish = await tx.paroisse.create({
      data: { ...data, confidence: "CONFIRMED_CURRENT", source: "Administration diocésaine", sourceDate: now, verifiedAt: now, sections: { create: { name: PARISH_SECTION_NAME } } },
      select: { id: true, name: true },
    });
    await tx.auditLog.create({ data: { accountId: actor.accountId, action: "CREATE_PARISH", entityType: "PARISH", entityId: parish.id, after: { ...data, section: PARISH_SECTION_NAME }, ipAddress: actor.ipAddress } });
    return parish;
  });
}

export function updateParish(actor: OrganisationActor, id: string, input: ParishInput) {
  return transaction(async (tx) => {
    const before = await tx.paroisse.findFirst({ where: { id, isActive: true, doyenne: { dioceseId: actor.dioceseId } }, select: { name: true, doyenneId: true, villeId: true, address: true } });
    if (!before) throw new OrganisationRefusedError("PARISH_NOT_FOUND");
    const data = await resolveParish(tx, actor.dioceseId, input, id);
    const parish = await tx.paroisse.update({ where: { id }, data, select: { id: true, name: true } });
    await tx.auditLog.create({ data: { accountId: actor.accountId, action: "UPDATE_PARISH", entityType: "PARISH", entityId: id, before, after: data, ipAddress: actor.ipAddress } });
    return parish;
  });
}
