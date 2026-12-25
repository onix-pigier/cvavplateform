import "server-only";
import { errorCode, logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { vapidAuthorization, type PushKeys } from "@/lib/push-policy";

export function pushKeys(): PushKeys | null {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  return publicKey && privateKey ? { publicKey, privateKey } : null;
}

/**
 * Prévient les appareils abonnés des administrateurs diocésains qu'un message est arrivé.
 * L'alerte part vide : le texte est dans public/sw.js, rien du message ne passe par Google, Mozilla ou Apple.
 */
export async function notifyContactMessage() {
  const keys = pushKeys();
  if (!keys) return;
  try {
    const now = new Date();
    // Rôle relu à chaque envoi : un administrateur remplacé ou suspendu ne reçoit plus rien.
    const subscriptions = await prisma.pushSubscription.findMany({
      where: { account: { status: "ACTIVE", person: { status: "ACTIVE" }, userRoles: { some: { role: { code: "SUPER_ADMIN" }, scopeType: "DIOCESE", startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] } } } },
      select: { id: true, endpoint: true },
    });
    await Promise.all(subscriptions.map(async ({ id, endpoint }) => {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          // Topic : un téléphone resté éteint ne reçoit qu'une alerte à son réveil, pas dix.
          headers: { Authorization: await vapidAuthorization(endpoint, keys, process.env.SITE_URL ?? ""), TTL: "86400", Urgency: "high", Topic: "messages" },
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
        });
        // L'appareil s'est désabonné, ou le navigateur a été réinitialisé.
        if (response.status === 404 || response.status === 410) await prisma.pushSubscription.deleteMany({ where: { id } });
        else if (!response.ok) logger.error("push_refused", { status: response.status, service: new URL(endpoint).hostname });
      } catch (error) {
        logger.error("push_failed", { code: errorCode(error), service: new URL(endpoint).hostname });
      }
    }));
  } catch (error) {
    logger.error("push_unavailable", { code: errorCode(error) });
  }
}
