"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { destroySession, getSession, revokeAccountSessions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Déconnecte un appareil précis du compte courant. */
export async function revokeDevice(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const sessionId = String(formData.get("sessionId") ?? "");
  if (!sessionId) return;
  if (sessionId === session.sessionId) {
    await destroySession();
    redirect("/login");
  }
  await prisma.$transaction(async (tx) => {
    // Le filtre accountId empêche de révoquer la session d'un autre compte.
    const result = await tx.session.updateMany({
      where: { id: sessionId, accountId: session.accountId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "USER_REVOKED_DEVICE" },
    });
    if (result.count === 1) {
      await tx.auditLog.create({ data: { accountId: session.accountId, action: "SESSION_REVOKED", entityType: "SESSION", entityId: sessionId, after: { reason: "USER_REVOKED_DEVICE" } } });
    }
  });
  revalidatePath("/espace/appareils");
}

/** Déconnecte tous les autres appareils, en gardant celui-ci. */
export async function revokeOtherDevices() {
  const session = await getSession();
  if (!session) redirect("/login");
  const count = await revokeAccountSessions(session.accountId, "USER_REVOKED_ALL_OTHERS", { exceptSessionId: session.sessionId });
  await prisma.auditLog.create({ data: { accountId: session.accountId, action: "SESSIONS_REVOKED", entityType: "ACCOUNT", entityId: session.accountId, after: { reason: "USER_REVOKED_ALL_OTHERS", count } } });
  revalidatePath("/espace/appareils");
}
