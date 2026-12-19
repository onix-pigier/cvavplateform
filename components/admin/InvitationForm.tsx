"use client";

import { useActionState } from "react";
import { inviteAction, type InvitationState } from "@/app/admin/acces/actions";
import { CopyButton } from "@/components/registration/CopyButton";

const initialState: InvitationState = {};

/** Saisie de l'e-mail Google attendu, puis affichage unique du lien d'invitation. */
export function InvitationForm({ accountId, name, role, scopeId }: { accountId: string; name: string; role: string; scopeId: string }) {
  const [state, action, pending] = useActionState(inviteAction, initialState);
  const errorId = `invitation-erreur-${accountId}`;
  if (state.url) {
    return <div role="status" className="grid gap-2 rounded-xl bg-surface-container-low p-3 text-sm">
      <p className="font-medium text-primary">Lien d’invitation pour {name}, valable 72 h et à usage unique :</p>
      <code className="block break-all rounded-lg bg-surface px-3 py-2 text-xs">{state.url}</code>
      <div className="flex flex-wrap items-center gap-2"><CopyButton text={state.url} label="Copier le lien" /><span className="text-xs text-on-surface-variant">Transmettez-le directement à la personne. Il ne sera plus affiché.</span></div>
    </div>;
  }
  return <form action={action} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-start">
    <input type="hidden" name="accountId" value={accountId} />
    <input type="hidden" name="role" value={role} />
    <input type="hidden" name="scopeId" value={scopeId} />
    <label className="grid gap-1 text-sm">
      <span className="font-medium text-on-surface">Adresse Google de {name}</span>
      <input name="email" type="email" required autoComplete="off" inputMode="email" placeholder="prenom.nom@gmail.com" aria-describedby={state.error && state.accountId === accountId ? errorId : undefined} className="min-h-11 rounded-xl border border-outline-variant bg-surface px-3 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm" />
    </label>
    <button type="submit" disabled={pending} className="min-h-11 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary disabled:opacity-60 sm:mt-6">{pending ? "Création…" : "Créer l’invitation"}</button>
    {state.error && state.accountId === accountId && <p id={errorId} className="text-sm text-error sm:col-span-2">{state.error}</p>}
  </form>;
}
