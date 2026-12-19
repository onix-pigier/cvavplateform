"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { createInvitation, inviterAssignment, revokeInvitation } from "@/lib/google-auth/invitations";

export interface InvitationState { error?: string; url?: string; expiresAt?: string; accountId?: string }

export async function inviteAction(_previous: InvitationState, formData: FormData): Promise<InvitationState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const assignment = inviterAssignment(session, String(formData.get("role") ?? ""), String(formData.get("scopeId") ?? ""));
  if (!assignment) return { error: "Votre rôle ne permet pas d'inviter." };
  const accountId = String(formData.get("accountId") ?? "");
  const result = await createInvitation(session, assignment, accountId, String(formData.get("email") ?? ""));
  if (!result.ok) return { error: result.error, accountId };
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
