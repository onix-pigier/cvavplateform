import { z } from "zod";
import { jsonData, jsonError } from "@/lib/http";
import { errorCode, logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { consumePublicRateLimit } from "@/lib/public-rate-limit";
import { clientIp } from "@/lib/client-ip";

const newsletterSchema = z.object({
  email: z.string().trim().email().max(160),
  consent: z.literal(true),
  // Pot de miel : accepté sans contrainte, pour répondre « reçu » en silence au robot (plus bas), sans révéler le piège.
  website: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  const rate = consumePublicRateLimit("public-newsletter", clientIp(request.headers), 3, 60 * 60 * 1000);
  if (!rate.allowed) return jsonError("RATE_LIMITED", "Trop de demandes. Réessayez plus tard.", 429, request);

  let input: z.infer<typeof newsletterSchema>;
  try {
    input = newsletterSchema.parse(await request.json());
  } catch {
    return jsonError("VALIDATION_ERROR", "Saisissez une adresse e-mail valide et acceptez la réception des nouvelles.", 422, request);
  }

  if (input.website) return jsonData({ accepted: true });

  try {
    await prisma.newsletterSubscription.upsert({
      where: { email: input.email },
      create: { email: input.email, status: "ACTIVE" },
      update: { status: "ACTIVE", consentedAt: new Date() },
    });
    logger.info("newsletter_subscription_received");
    return jsonData({ accepted: true }, undefined, { status: 201 });
  } catch (error) {
    logger.error("newsletter_subscription_failed", { code: errorCode(error) });
    return jsonError("NEWSLETTER_UNAVAILABLE", "L’inscription est momentanément indisponible.", 503, request);
  }
}
