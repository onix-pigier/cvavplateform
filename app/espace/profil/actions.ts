"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { getPersonRecord } from "@/lib/admin/portal-data";
import { clientIp } from "@/lib/client-ip";
import { isUnder18 } from "@/lib/members/age";
import { encodePhoto } from "@/lib/members/photo";
import { prisma } from "@/lib/prisma";

export type PhotoState = { error?: string; done?: "saved" | "deleted" };

/** Sa propre fiche, ou celle d'un membre que l'administrateur a le droit de modifier. */
async function photoTarget(formData: FormData) {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." } as const;
  if (session.authMethod === "RECOVERY") return { error: "Un accès de secours ne permet pas de changer une photo." } as const;
  const personId = String(formData.get("personId") ?? "");
  if (!personId) {
    const person = await prisma.person.findUniqueOrThrow({ where: { id: session.personId }, select: { id: true, birthDate: true } });
    return { session, person, own: true, page: "/espace/profil" } as const;
  }
  const context = await getAdminContext(session, String(formData.get("role") ?? ""), String(formData.get("scopeId") ?? ""));
  const person = context?.canUpdateIdentity ? await getPersonRecord(context, personId) : null;
  if (!person) return { error: "Vous ne pouvez pas changer la photo de cette personne." } as const;
  return { session, person, own: false, page: `/admin/personnes/${person.id}` } as const;
}

export async function savePhoto(_previous: PhotoState, formData: FormData): Promise<PhotoState> {
  const target = await photoTarget(formData);
  if ("error" in target) return { error: target.error };
  const { session, person, own, page } = target;
  const minor = isUnder18(person.birthDate);
  if (own && minor) return { error: "Avant 18 ans, la photo est ajoutée par la paroisse, avec l’accord écrit d’un parent ou du responsable légal." };
  if (!own && formData.get("consent") !== "on") return { error: minor ? "Confirmez l’accord écrit du parent ou du responsable légal." : "Confirmez que la personne est d’accord." };
  const file = formData.get("photo");
  if (!(file instanceof File) || !file.size) return { error: "Choisissez une photo." };
  const encoded = await encodePhoto(new Uint8Array(await file.arrayBuffer()));
  if (!encoded) return { error: "Ce fichier n’est pas une photo lisible. Choisissez une image JPEG, PNG ou WebP." };
  const data = { ...encoded, guardianConsent: minor };
  const ipAddress = clientIp(await headers());
  await prisma.$transaction([
    prisma.personPhoto.upsert({ where: { personId: person.id }, create: { personId: person.id, ...data }, update: data }),
    prisma.auditLog.create({ data: { accountId: session.accountId, action: "UPDATE_PERSON_PHOTO", entityType: "PERSON", entityId: person.id, after: { own, guardianConsent: minor }, ipAddress } }),
  ]);
  revalidatePath(page);
  return { done: "saved" };
}

/** Toujours permis à la personne, même mineure : retirer sa photo ne demande l'accord de personne. */
export async function deletePhoto(_previous: PhotoState, formData: FormData): Promise<PhotoState> {
  const target = await photoTarget(formData);
  if ("error" in target) return { error: target.error };
  const { session, person, own, page } = target;
  const ipAddress = clientIp(await headers());
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.personPhoto.deleteMany({ where: { personId: person.id } });
    if (count) await tx.auditLog.create({ data: { accountId: session.accountId, action: "DELETE_PERSON_PHOTO", entityType: "PERSON", entityId: person.id, after: { own }, ipAddress } });
  });
  revalidatePath(page);
  return { done: "deleted" };
}
