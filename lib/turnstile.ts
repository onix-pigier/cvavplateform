import { logger } from "@/lib/logger";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Clés d'essai publiques de Cloudflare : elles acceptent tout le monde. */
const TEST_SECRET = /^[123]x0+AA$/;

export const TURNSTILE_REFUSED = "La vérification anti-robot n’a pas abouti. Attendez la coche verte, puis renvoyez le formulaire.";

/** Vrai seulement si Cloudflare confirme le jeton. Clé absente, jeton absent ou Cloudflare injoignable : refus. */
export async function turnstilePassed(token: unknown): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || (process.env.NODE_ENV === "production" && TEST_SECRET.test(secret))) {
    logger.error("turnstile_not_configured");
    return false;
  }
  if (typeof token !== "string" || !token || token.length > 2_048) return false;
  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const result = await response.json() as { success?: unknown; "error-codes"?: unknown };
    if (result.success === true) return true;
    logger.warn("turnstile_refused", { codes: result["error-codes"] });
  } catch {
    logger.error("turnstile_unreachable");
  }
  return false;
}
