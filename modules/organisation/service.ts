import type { z } from "zod";
import { getSession } from "@/lib/auth";
import { authorize } from "@/lib/rbac/authorize";
import { createDeanerySchema, createParishSchema, updateDeanerySchema, updateParishSchema } from "./schema";
import * as repository from "./repository";

export class ForbiddenError extends Error {}
export class ValidationError extends Error {
  constructor(message: string, readonly fieldErrors: Record<string, string> = {}) { super(message); }
}

/** Doyennés et paroisses : l'administrateur diocésain, et lui seul, dans son diocèse. */
async function requireDiocesanAdmin(actionCode: "CREATE" | "UPDATE") {
  const session = await getSession();
  if (!session) throw new ForbiddenError("Votre session a expiré. Reconnectez-vous.");
  const dioceseId = session.roles.find((role) => role.roleCode === "SUPER_ADMIN" && role.scopeType === "DIOCESE" && role.scopeId)?.scopeId;
  if (!dioceseId || !(await authorize({ resourceCode: "ORGANISATION", actionCode, targetScopeType: "DIOCESE", targetScopeId: dioceseId })).allowed) {
    throw new ForbiddenError("Seul l’administrateur diocésain peut ajouter ou corriger un doyenné ou une paroisse.");
  }
  return { accountId: session.accountId, dioceseId };
}

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "name")] ??= issue.message;
  throw new ValidationError("Vérifiez les champs signalés.", fieldErrors);
}

const refusals: Record<repository.OrganisationRefusal, { field?: string; message: string }> = {
  DEANERY_EXISTS: { field: "name", message: "Un doyenné porte déjà ce nom." },
  PARISH_EXISTS: { field: "name", message: "Une paroisse de cette ville porte déjà ce nom." },
  DEANERY_NOT_FOUND: { message: "Ce doyenné est introuvable. Actualisez la page." },
  TARGET_DEANERY_NOT_FOUND: { field: "doyenneId", message: "Choisissez un doyenné de votre diocèse." },
  PARISH_NOT_FOUND: { message: "Cette paroisse est introuvable. Actualisez la page." },
  TOWN_NOT_FOUND: { field: "villeId", message: "Choisissez une ville de la liste ou indiquez-en une nouvelle." },
};

async function save<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (!(error instanceof repository.OrganisationRefusedError)) throw error;
    const { field, message } = refusals[error.code];
    throw new ValidationError(message, field ? { [field]: message } : {});
  }
}

export async function createDeanery(raw: unknown, ipAddress: string | null) {
  const actor = await requireDiocesanAdmin("CREATE");
  return save(repository.createDeanery({ ...actor, ipAddress }, parse(createDeanerySchema, raw).name));
}

export async function updateDeanery(raw: unknown, ipAddress: string | null) {
  const actor = await requireDiocesanAdmin("UPDATE");
  const { id, name } = parse(updateDeanerySchema, raw);
  return save(repository.updateDeanery({ ...actor, ipAddress }, id, name));
}

export async function createParish(raw: unknown, ipAddress: string | null) {
  const actor = await requireDiocesanAdmin("CREATE");
  return save(repository.createParish({ ...actor, ipAddress }, parse(createParishSchema, raw)));
}

export async function updateParish(raw: unknown, ipAddress: string | null) {
  const actor = await requireDiocesanAdmin("UPDATE");
  const { id, ...input } = parse(updateParishSchema, raw);
  return save(repository.updateParish({ ...actor, ipAddress }, id, input));
}
