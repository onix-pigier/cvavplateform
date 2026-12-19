"use server";

import { redirect } from "next/navigation";
import type { Route } from "next";
import { headers } from "next/headers";
import { createSession } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { logger } from "@/lib/logger";
import { verifyRecoveryLogin } from "@/lib/recovery-access";

export interface RecoveryLoginState { error?: string }

/** Connexion d'un chef par code de secours : session de 4 h réduite à l'appel de son équipe. */
export async function recoveryLoginAction(_previous: RecoveryLoginState, formData: FormData): Promise<RecoveryLoginState> {
  const username = String(formData.get("username") ?? "").trim();
  const code = String(formData.get("code") ?? "");
  if (!username || !code.trim()) return { error: "Saisissez votre numéro de membre et le code reçu." };

  const result = await verifyRecoveryLogin(username, code, clientIp(await headers()) ?? "unknown");
  if (!result.ok) {
    logger.warn("recovery_login_rejected", { reason: result.error });
    return { error: result.error === "throttled" ? "Trop d’essais. Réessayez dans une heure ou demandez un nouveau code à votre administrateur paroissial." : "Numéro de membre ou code incorrect, expiré ou révoqué." };
  }

  const session = await createSession(result.accountId, { method: "RECOVERY", recoveryExpiresAt: result.accessExpiresAt });
  const team = session.roles[0];
  redirect(`/admin/activites?role=CHEF_TERRAIN&scopeId=${encodeURIComponent(team?.scopeId ?? "")}` as Route);
}
