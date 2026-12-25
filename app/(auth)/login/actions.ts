"use server";

import { redirect } from "next/navigation";
import type { Route } from "next";
import { prisma } from "@/lib/prisma";
import { createPasswordChangeSession, createSession, hashPassword, verifyPassword } from "@/lib/auth";
import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { consumeLoginAttempt } from "@/lib/login-throttle";
import { clientIp } from "@/lib/client-ip";
import { logger } from "@/lib/logger";
import { roleHomePath, safeNextPath } from "@/lib/role-home";
import { isPasswordLoginBlocked } from "@/lib/google-auth/policy";

// Empreinte factice (calculée une fois) : un compte absent ou inactif coûte le
// même calcul bcrypt qu'un mauvais mot de passe, sans écart de temps révélateur.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(32).toString("base64url")));

export interface LoginState {
  error?: string;
  fieldErrors?: { username?: string; password?: string };
}

/// WF-21 — Connexion & authentification. Toute tentative d'accès invalide
/// reçoit le même message générique (ne jamais révéler si c'est l'identifiant
/// ou le mot de passe qui est faux).
export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const typed = String(formData.get("username") ?? "").trim();
  // Matricule militant (CVAV-2026-000123) accepté en minuscules ; les autres identifiants restent tels quels.
  const username = /^cvav-\d{4}-\d{6}$/i.test(typed) ? typed.toUpperCase() : typed;
  const password = String(formData.get("password") ?? "");
  const nextUrl = String(formData.get("next") ?? "");

  if (!username || !password) {
    return {
      fieldErrors: {
        ...(!username ? { username: "Saisissez votre numéro de membre." } : {}),
        ...(!password ? { password: "Saisissez votre mot de passe." } : {}),
      },
    };
  }

  if (!consumeLoginAttempt(clientIp(await headers()) ?? "unknown", username)) {
    return { error: "Trop de tentatives. Réessayez dans quelques minutes." };
  }

  const account = await prisma.account.findUnique({ where: { username } });
  if (!account || account.status !== "ACTIVE") {
    await verifyPassword(password, await getDummyHash());
    logger.warn("login_rejected", { reason: "invalid_account" });
    return {
      fieldErrors: {
        username: "Numéro de membre ou mot de passe incorrect.",
        password: "Numéro de membre ou mot de passe incorrect.",
      },
    };
  }

  const valid = await verifyPassword(password, account.passwordHash);
  if (!valid) {
    logger.warn("login_rejected", { reason: "invalid_password" });
    return {
      fieldErrors: {
        username: "Numéro de membre ou mot de passe incorrect.",
        password: "Numéro de membre ou mot de passe incorrect.",
      },
    };
  }

  // Encadrement lié à Google (ou tout l'encadrement si le diocèse l'impose) : mot de passe refusé.
  const now = new Date();
  const [activeRoles, googleIdentity, settings] = await Promise.all([
    prisma.userRole.findMany({ where: { accountId: account.id, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] }, select: { role: { select: { code: true } } } }),
    prisma.authIdentity.findFirst({ where: { accountId: account.id, provider: "google" }, select: { id: true } }),
    prisma.dioceseSettings.findFirst({ select: { staffPasswordLoginDisabled: true } }),
  ]);
  if (isPasswordLoginBlocked(activeRoles.map(({ role }) => ({ roleCode: role.code })), Boolean(googleIdentity), settings?.staffPasswordLoginDisabled ?? false)) {
    logger.warn("login_rejected", { reason: "google_required" });
    return { error: "Votre fonction impose la connexion avec Google. Utilisez « Continuer avec Google »." };
  }

  if (account.passwordChangeRequired) {
    // Atomically consume the temporary credential: only one concurrent login
    // can exchange it for the short-lived password-setup session.
    const replacementHash = await hashPassword(randomBytes(32).toString("base64url"));
    const consumed = await prisma.account.updateMany({
      where: { id: account.id, passwordHash: account.passwordHash, passwordChangeRequired: true, status: "ACTIVE" },
      data: { passwordHash: replacementHash, sessionVersion: { increment: 1 } },
    });
    if (consumed.count !== 1) {
      return { error: "Ce secret temporaire a déjà été utilisé. Demandez un nouveau secret à votre administrateur." };
    }
    await createPasswordChangeSession(account.id);
    redirect("/change-password" as Route);
  }

  const session = await createSession(account.id);
  // ?next= n'est suivi que vers un espace interne (chemin normalisé vérifié).
  const safeNext = safeNextPath(nextUrl);
  if (safeNext) redirect(safeNext as Route);
  redirect(roleHomePath(session.roles) as Route);
}
