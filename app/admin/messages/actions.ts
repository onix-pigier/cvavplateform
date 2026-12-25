"use server";

import { redirect } from "next/navigation";
import type { Route } from "next";
import { getSession } from "@/lib/auth";
import { isDiocesanArbiter } from "@/lib/members/pre-registration-review";
import { prisma } from "@/lib/prisma";
import { isPushEndpoint } from "@/lib/push-policy";

/** Classe un message du formulaire de contact, ou le remet à traiter. Réservé au diocèse. */
export async function updateContactMessage(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!isDiocesanArbiter(session.roles)) redirect("/admin/dashboard");
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (/^[0-9a-f-]{36}$/i.test(id) && ["NEW", "CLOSED"].includes(status)) {
    const before = status === "NEW" ? "CLOSED" : "NEW";
    await prisma.$transaction(async (tx) => {
      const changed = await tx.publicContactRequest.updateMany({ where: { id, status: before }, data: { status } });
      if (changed.count !== 1) return;
      await tx.auditLog.create({ data: {
        accountId: session.accountId, action: "UPDATE_CONTACT_MESSAGE", entityType: "CONTACT_MESSAGE", entityId: id, before: { status: before }, after: { status },
      } });
    });
  }
  redirect("/admin/messages" as Route);
}

/** Abonne cet appareil aux notifications. Un appareil ne prévient qu'un compte : le dernier qui l'a activé. */
export async function savePushSubscription(endpoint: string): Promise<boolean> {
  const session = await getSession();
  if (!session || !isDiocesanArbiter(session.roles) || !isPushEndpoint(endpoint)) return false;
  await prisma.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, accountId: session.accountId }, update: { accountId: session.accountId } });
  return true;
}

export async function removePushSubscription(endpoint: string) {
  const session = await getSession();
  if (session && typeof endpoint === "string") await prisma.pushSubscription.deleteMany({ where: { endpoint, accountId: session.accountId } });
}
