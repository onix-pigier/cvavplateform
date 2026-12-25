"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { getEditablePlace, type EditablePlace } from "@/lib/admin/public-page";
import { clientIp } from "@/lib/client-ip";
import type { Prisma } from "@/lib/generated/prisma/client";
import { optionalEmail, optionalPhone } from "@/lib/members/identity";
import { encodePhoto, encodeWidePhoto } from "@/lib/members/photo";
import { prisma } from "@/lib/prisma";
import { PUBLIC_DIRECTORY_TAG } from "@/modules/organisation/public-page";

export type PublicPageState = { error?: string; fieldErrors?: Record<string, string>; done?: string };
type Tx = Prisma.TransactionClient;
type Place = Pick<EditablePlace, "scopeType" | "scopeId">;

const MAX_LEADERS = 20;
class Refused extends Error {}

const text = (max: number) => z.preprocess(
  (value) => typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() || undefined : undefined,
  z.string().max(max, `Limitez ce texte à ${max} caractères.`).optional(),
);
const infoSchema = z.object({ presentation: text(1200), meetings: text(300), phone: optionalPhone, email: optionalEmail, address: text(180) });
const leaderSchema = z.object({
  name: z.string().trim().min(3, "Indiquez le prénom et le nom.").max(120, "Limitez le nom à 120 caractères."),
  role: z.string().trim().min(3, "Indiquez la fonction.").max(80, "Limitez la fonction à 80 caractères."),
});

/** Vérifie le droit sur le lieu, écrit, note dans le journal, puis renouvelle le portail. */
async function publish(formData: FormData, action: string, done: string, write: (tx: Tx, place: EditablePlace) => Promise<Prisma.InputJsonObject | void>): Promise<PublicPageState> {
  const value = (name: string) => String(formData.get(name) ?? "");
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  // Une action s'appelle depuis n'importe quelle page : le proxy ne suffit pas pour l'accès de secours.
  const context = session.authMethod === "RECOVERY" ? null : await getAdminContext(session, value("role"), value("scopeId"));
  const place = context && await getEditablePlace(context, value("placeType"), value("placeId"));
  if (!place) return { error: "Vous ne pouvez pas modifier la page publique de ce lieu." };
  const ipAddress = clientIp(await headers());
  try {
    await prisma.$transaction(async (tx) => {
      const details = await write(tx, place);
      await tx.auditLog.create({ data: { accountId: session.accountId, action, entityType: "PUBLIC_PAGE", entityId: place.scopeId, after: { scopeType: place.scopeType, ...details }, ipAddress } });
    });
  } catch (error) {
    if (error instanceof Refused) return { error: error.message };
    throw error;
  }
  updateTag(PUBLIC_DIRECTORY_TAG);
  return { done };
}

function invalid(error: z.ZodError): PublicPageState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
  return { error: "Vérifiez les champs signalés.", fieldErrors };
}

const key = ({ scopeType, scopeId }: Place) => ({ scopeType_scopeId: { scopeType, scopeId } });
const at = ({ scopeType, scopeId }: Place) => ({ scopeType, scopeId });
const dropImage = async (tx: Tx, id: string | null | undefined) => { if (id) await tx.publicImage.deleteMany({ where: { id } }); };

async function readPhoto<T>(formData: FormData, encode: (input: Uint8Array) => Promise<T | null>): Promise<T | null | undefined> {
  const file = formData.get("photo");
  return file instanceof File && file.size ? encode(new Uint8Array(await file.arrayBuffer())) : undefined;
}
const UNREADABLE = "Ce fichier n’est pas une photo lisible. Choisissez une image JPEG, PNG ou WebP.";

export async function savePublicInfo(_previous: PublicPageState, formData: FormData): Promise<PublicPageState> {
  const parsed = infoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { address = null, presentation = null, meetings = null, phone = null, email = null } = parsed.data;
  return publish(formData, "UPDATE_PUBLIC_PAGE", "Les informations sont publiées.", async (tx, place) => {
    const data = { presentation, meetings, phone, email };
    await tx.publicPage.upsert({ where: key(place), create: { ...at(place), ...data }, update: data });
    if (place.scopeType === "PAROISSE" && address !== place.address) await tx.paroisse.update({ where: { id: place.scopeId }, data: { address } });
  });
}

const photoField = (formData: FormData) => formData.get("kind") === "team" ? "teamPhotoId" as const : "coverId" as const;

export async function savePublicPhoto(_previous: PublicPageState, formData: FormData): Promise<PublicPageState> {
  if (formData.get("consent") !== "on") return { error: "Confirmez l’accord des personnes reconnaissables sur la photo." };
  const photo = await readPhoto(formData, encodeWidePhoto);
  if (!photo) return { error: photo === null ? UNREADABLE : "Choisissez une photo." };
  const field = photoField(formData);
  return publish(formData, "UPDATE_PUBLIC_PHOTO", "La photo est publiée.", async (tx, place) => {
    if (field === "coverId" && place.scopeType === "DIOCESE") throw new Refused("La page d’accueil garde ses propres photos.");
    const before = await tx.publicPage.findUnique({ where: key(place), select: { coverId: true, teamPhotoId: true } });
    const { id } = await tx.publicImage.create({ data: { data: photo }, select: { id: true } });
    await tx.publicPage.upsert({ where: key(place), create: { ...at(place), [field]: id }, update: { [field]: id } });
    await dropImage(tx, before?.[field]);
    return { photo: field === "coverId" ? "cover" : "team" };
  });
}

export async function deletePublicPhoto(_previous: PublicPageState, formData: FormData): Promise<PublicPageState> {
  const field = photoField(formData);
  return publish(formData, "DELETE_PUBLIC_PHOTO", "La photo est retirée du portail.", async (tx, place) => {
    const page = await tx.publicPage.findUnique({ where: key(place), select: { coverId: true, teamPhotoId: true } });
    await dropImage(tx, page?.[field]);
    return { photo: field === "coverId" ? "cover" : "team" };
  });
}

export async function saveLeader(_previous: PublicPageState, formData: FormData): Promise<PublicPageState> {
  const parsed = leaderSchema.safeParse({ name: formData.get("name") ?? "", role: formData.get("function") ?? "" });
  if (!parsed.success) return invalid(parsed.error);
  if (formData.get("consent") !== "on") return { error: "Confirmez que la personne est majeure et d’accord." };
  const photo = await readPhoto(formData, encodePhoto);
  if (photo === null) return { error: UNREADABLE };
  const id = String(formData.get("leaderId") ?? "");
  return publish(formData, "SAVE_PUBLIC_LEADER", id ? "La présentation est à jour." : "La personne est ajoutée.", async (tx, place) => {
    const leaders = await tx.publicLeader.findMany({ where: at(place), select: { id: true, position: true, photoId: true } });
    const before = leaders.find((leader) => leader.id === id);
    if (id && !before) throw new Refused("Cette personne n’est plus dans la liste. Actualisez la page.");
    if (!id && leaders.length >= MAX_LEADERS) throw new Refused(`La liste est limitée à ${MAX_LEADERS} personnes.`);
    const photoId = photo ? (await tx.publicImage.create({ data: { data: photo.image }, select: { id: true } })).id : before?.photoId;
    const data = { ...parsed.data, photoId, consentAt: new Date() };
    if (before) await tx.publicLeader.update({ where: { id }, data });
    else await tx.publicLeader.create({ data: { ...at(place), ...data, position: Math.max(-1, ...leaders.map((leader) => leader.position)) + 1 } });
    if (photo) await dropImage(tx, before?.photoId);
    return { role: parsed.data.role };
  });
}

export async function deleteLeader(_previous: PublicPageState, formData: FormData): Promise<PublicPageState> {
  return publish(formData, "DELETE_PUBLIC_LEADER", "La personne est retirée du portail.", async (tx, place) => {
    const leader = await tx.publicLeader.findFirst({ where: { ...at(place), id: String(formData.get("leaderId")) }, select: { id: true, photoId: true, role: true } });
    if (!leader) throw new Refused("Cette personne n’est plus dans la liste. Actualisez la page.");
    await tx.publicLeader.delete({ where: { id: leader.id } });
    await dropImage(tx, leader.photoId);
    return { role: leader.role };
  });
}

/** Échange une personne avec celle qui la précède, puis renumérote la liste. */
export async function moveLeaderUp(_previous: PublicPageState, formData: FormData): Promise<PublicPageState> {
  return publish(formData, "SAVE_PUBLIC_LEADER", "L’ordre est changé.", async (tx, place) => {
    const leaders = await tx.publicLeader.findMany({ where: at(place), orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true } });
    const index = leaders.findIndex((leader) => leader.id === formData.get("leaderId"));
    if (index < 1) throw new Refused("Cette personne est déjà en premier, ou n’est plus dans la liste.");
    [leaders[index - 1], leaders[index]] = [leaders[index]!, leaders[index - 1]!];
    for (const [position, { id }] of leaders.entries()) await tx.publicLeader.update({ where: { id }, data: { position } });
    return { moved: true };
  });
}
