"use client";

import Link from "next/link";
import { useActionState } from "react";
import { inviteAction, type InvitationState } from "@/app/admin/acces/actions";
import { CopyButton } from "@/components/registration/CopyButton";
import { keepValues } from "@/components/admin/submit";
import { errorTextClass, fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

const initialState: InvitationState = {};

/** Saisie de l'e-mail Google attendu, puis affichage unique du lien d'invitation. */
export function InvitationForm({ accountId, name, role, scopeId }: { accountId: string; name: string; role: string; scopeId: string }) {
  const [state, action, pending] = useActionState(inviteAction, initialState);
  const errorId = `invitation-erreur-${accountId}`;
  const error = state.accountId === accountId ? state.error : undefined;
  if (state.url) return <div role="status" className="rounded-2xl bg-ciel-100 p-4 text-[15px] leading-6">
    <p className="font-semibold text-marine-950">Lien d’invitation de {name}, valable 72 heures et une seule fois :</p>
    <code className="my-3 block select-all break-all rounded-xl bg-white px-3 py-2 text-[14px]">{state.url}</code>
    <CopyButton text={state.url} label="Copier le lien" />
    <p className="mt-2">Envoyez-le directement à la personne. Il ne sera plus affiché.</p>
  </div>;
  return <form action={action} onSubmit={keepValues(action)}>
    <input type="hidden" name="accountId" value={accountId} />
    <input type="hidden" name="role" value={role} />
    <input type="hidden" name="scopeId" value={scopeId} />
    <label htmlFor={`invitation-${accountId}`} className={labelClass}>Adresse Google de {name}</label>
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <input id={`invitation-${accountId}`} name="email" type="email" required autoComplete="off" inputMode="email" placeholder="prenom.nom@gmail.com" aria-invalid={Boolean(error) || undefined} aria-describedby={error ? errorId : undefined} className={`${fieldClass(Boolean(error))} sm:max-w-sm`} />
      <button type="submit" disabled={pending} className={`${toolButtonClass} min-h-12 shrink-0`}>{pending ? "Création…" : "Créer l’invitation"}</button>
    </div>
    {error && <p id={errorId} role="alert" className={errorTextClass}>{error}{state.reauth && <> <Link href="/login?next=/admin/acces" className="font-semibold underline">Se reconnecter</Link></>}</p>}
  </form>;
}
