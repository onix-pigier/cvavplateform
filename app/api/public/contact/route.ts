import { after } from "next/server";
import { z } from "zod";
import { jsonData, jsonError } from "@/lib/http";
import { errorCode, logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { consumePublicRateLimit } from "@/lib/public-rate-limit";
import { clientIp } from "@/lib/client-ip";
import { notifyContactMessage } from "@/lib/push";
import { TURNSTILE_REFUSED, turnstilePassed } from "@/lib/turnstile";

const contactSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(30).optional(),
  subject: z.enum(["JOIN", "ACTIVITY", "PARTNERSHIP", "OTHER"]),
  message: z.string().trim().min(10).max(2_000),
  consent: z.literal(true),
  // Pot de miel : accepté sans contrainte, pour répondre « reçu » en silence au robot (plus bas), sans révéler le piège.
  website: z.string().max(200).optional(),
  turnstileToken: z.string().max(2_048).optional(),
});

export async function POST(request: Request) {
  const rate = consumePublicRateLimit("public-contact", clientIp(request.headers), 5, 15 * 60 * 1000);
  if (!rate.allowed) return jsonError("RATE_LIMITED", "Trop de messages. Réessayez dans quelques minutes.", 429, request);

  let input: z.infer<typeof contactSchema>;
  try {
    input = contactSchema.parse(await request.json());
  } catch {
    return jsonError("VALIDATION_ERROR", "Vérifiez les champs du formulaire.", 422, request);
  }

  // Honeypot silencieux : un robot rempli ce champ, mais l’interface humaine ne l’affiche pas.
  if (input.website) return jsonData({ accepted: true });
  if (!(await turnstilePassed(input.turnstileToken))) return jsonError("TURNSTILE_REFUSED", TURNSTILE_REFUSED, 403, request);

  try {
    await prisma.publicContactRequest.create({
      data: {
        fullName: input.fullName,
        email: input.email,
        phone: input.phone || null,
        subject: input.subject,
        message: input.message,
        consent: input.consent,
      },
    });
    logger.info("public_contact_received", { subject: input.subject });
    after(notifyContactMessage);
    return jsonData({ accepted: true }, undefined, { status: 201 });
  } catch (error) {
    logger.error("public_contact_failed", { code: errorCode(error) });
    return jsonError("CONTACT_UNAVAILABLE", "Le formulaire est momentanément indisponible.", 503, request);
  }
}
