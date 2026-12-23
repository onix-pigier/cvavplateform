import { logger } from "@/lib/logger";
import { consumeRateLimit } from "@/lib/rate-limit";

/**
 * Limite d'un formulaire public par IP. Sans IP (next dev en local, sans proxy), un compteur
 * unique bloquerait tout le monde : pas de limite hors production ; en production, compteur
 * partagé gardé par défense, et signalé car le proxy devrait fournir l'adresse.
 */
// next dev ajoute lui-même X-Forwarded-For avec l'adresse de boucle locale.
const LOOPBACK = /^(127\.|::1$|::ffff:127\.)/;

export function consumePublicRateLimit(name: string, ip: string | null, limit: number, windowMs: number) {
  if (process.env.NODE_ENV !== "production" && ip && LOOPBACK.test(ip)) return { allowed: true };
  if (!ip) {
    if (process.env.NODE_ENV !== "production") return { allowed: true };
    logger.warn("public_rate_limit_without_ip", { name });
  }
  return consumeRateLimit(`${name}:${ip ?? "unknown"}`, limit, windowMs);
}
