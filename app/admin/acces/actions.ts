"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getSession, type SessionPayload } from "@/lib/auth";
import { getAdminContext, type AdminContext } from "@/lib/admin/context";
import { createStaffAccount, removeStaffRole } from "@/lib/admin/staff";
import { clientIp } from "@/lib/client-ip";
import { errorCode, logger } from "@/lib/logger";
import { createInvitation, inviterAssignment, revokeInvitation } from "@/lib/google-auth/invitations";
import { saveGoogleSettings } from "@/lib/google-auth/settings";
import { issueRecoveryAccess, recoveryIssuerAssignment, revokeRecoveryAccessByIssuer } from "@/lib/recovery-access";

export interface InvitationState { error?: string; reauth?: boolean; url?: string; expiresAt?: string; accountId?: string }

export async function inviteAction(_previous: InvitationState, formData: FormData): Promise<InvitationState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const assignment = inviterAssignment(session, String(formData.get("role") ?? ""), String(formData.get("scopeId") ?? ""));
  if (!assignment) return { error: "Votre rôle ne permet pas d'inviter." };
  const accountId = String(formData.get("accountId") ?? "");
  const result = await createInvitation(session, assignment, accountId, String(formData.get("email") ?? ""));
  if (!result.ok) return { error: result.error, reauth: result.reauth, accountId };
  revalidatePath("/admin/acces");
  return { url: result.url, expiresAt: result.expiresAt.toISOString(), accountId };
}

export async function revokeInvitationAction(formData: FormData) {
  const session = await getSession();
  if (!session) return;
  const assignment = inviterAssignment(session, String(formData.get("role") ?? ""), String(formData.get("scopeId") ?? ""));
  if (!assignment) return;
  await revokeInvitation(session, assignment, String(formData.get("accountId") ?? ""));
  revalidatePath("/admin/acces");
}

export interface RecoveryIssueState { error?: string; reauth?: boolean; code?: string; expiresAt?: string; accountId?: string }

export async function issueRecoveryAction(_previous: RecoveryIssueState, formData: FormData): Promise<RecoveryIssueState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const accountId = String(formData.get("accountId") ?? "");
  const assignment = recoveryIssuerAssignment(session, String(formData.get("scopeId") ?? ""));
  if (!assignment) return { error: "Seul l’administrateur paroissial délivre un accès de secours.", accountId };
  const result = await issueRecoveryAccess(session, assignment, { accountId, reason: String(formData.get("reason") ?? ""), days: formData.get("days") });
  if (!result.ok) return { error: result.error, reauth: result.reauth, accountId };
  revalidatePath("/admin/acces");
  return { code: result.code, expiresAt: result.expiresAt.toISOString(), accountId };
}

export async function revokeRecoveryAction(formData: FormData) {
  const session = await getSession();
  if (!session) return;
  const assignment = recoveryIssuerAssignment(session, String(formData.get("scopeId") ?? ""));
  if (!assignment) return;
  await revokeRecoveryAccessByIssuer(session, assignment, String(formData.get("accountId") ?? ""));
  revalidatePath("/admin/acces");
}

export type StaffAccountState = { status: "idle" | "error" | "success"; message?: string; reauth?: boolean; fieldErrors?: Record<string, string>; created?: { name: string; username: string; temporaryPassword?: string; invitationUrl?: string } };

async function staffSubmit(formData: FormData, work: (session: SessionPayload, context: AdminContext, ipAddress: string | null) => Promise<StaffAccountState>): Promise<StaffAccountState> {
  const session = await getSession();
  if (!session) return { status: "error", message: "Votre session a expiré. Reconnectez-vous." };
  try {
    const context = await getAdminContext(session, String(formData.get("role") ?? "") || "-", String(formData.get("scopeId") ?? ""));
    if (!context?.assignableRoles.length) return { status: "error", message: "Votre rôle ne permet pas de gérer les comptes." };
    const state = await work(session, context, clientIp(await headers()));
    if (state.status === "success") revalidatePath("/admin/acces");
    return state;
  } catch (error) {
    logger.error("staff_account_failed", { code: errorCode(error) });
    return { status: "error", message: "L’enregistrement n’a pas abouti. Réessayez." };
  }
}

export async function createStaffAccountAction(_previous: StaffAccountState, formData: FormData): Promise<StaffAccountState> {
  return staffSubmit(formData, (session, context, ipAddress) => createStaffAccount(session, context, Object.fromEntries(formData), ipAddress));
}

export async function removeStaffRoleAction(_previous: StaffAccountState, formData: FormData): Promise<StaffAccountState> {
  return staffSubmit(formData, (session, context, ipAddress) => removeStaffRole(session, context, String(formData.get("userRoleId") ?? ""), ipAddress));
}

export type GoogleSettingsState = { status: "idle" | "error" | "success"; message?: string; reauth?: boolean; fieldErrors?: Record<string, string> };

export async function saveGoogleSettingsAction(_previous: GoogleSettingsState, formData: FormData): Promise<GoogleSettingsState> {
  const session = await getSession();
  if (!session) return { status: "error", message: "Votre session a expiré. Reconnectez-vous." };
  const context = await getAdminContext(session, String(formData.get("role") ?? "") || "-", String(formData.get("scopeId") ?? ""));
  if (!context?.isDiocesanAdmin) return { status: "error", message: "Seul l’administrateur diocésain change ces réglages." };
  try {
    const state = await saveGoogleSettings(session, context.assignment.scopeId!, {
      domains: String(formData.get("domains") ?? ""),
      roles: formData.getAll("domainRoles").map(String),
      passwordDisabled: formData.get("passwordDisabled") === "on",
    }, clientIp(await headers()));
    if (state.status === "success") revalidatePath("/admin/acces");
    return state;
  } catch (error) {
    logger.error("google_settings_failed", { code: errorCode(error) });
    return { status: "error", message: "L’enregistrement n’a pas abouti. Réessayez." };
  }
}
