"use client";

import Link from "next/link";
import { useActionState } from "react";
import { issueRecoveryAction, type RecoveryIssueState } from "@/app/admin/acces/actions";
import { CopyButton } from "@/components/registration/CopyButton";
import { formatDate } from "@/components/admin/format";
import { keepValues } from "@/components/admin/submit";
import { errorTextClass, fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

const initialState: RecoveryIssueState = {};

/** Motif et durée, puis affichage unique du code de secours. */
export function RecoveryAccessForm({ accountId, name, scopeId, replaces }: { accountId: string; name: string; scopeId: string; replaces: boolean }) {
  const [state, action, pending] = useActionState(issueRecoveryAction, initialState);
  const errorId = `secours-erreur-${accountId}`;
  const error = state.accountId === accountId ? state.error : undefined;
  if (state.code && state.accountId === accountId) return <div role="status" className="rounded-2xl bg-ciel-100 p-4 text-[15px] leading-6">
    <p className="font-semibold text-marine-950">Code de secours de {name}, valable jusqu’au {formatDate(new Date(state.expiresAt!))} :</p>
    <code className="my-3 block select-all rounded-xl bg-white px-3 py-2 font-mono text-[19px] font-semibold text-marine-950">{state.code}</code>
    <CopyButton text={state.code} label="Copier le code" />
    <p className="mt-2">Remettez-le en main propre ou par message direct, avec son numéro de membre. Il ne sera plus affiché. La personne se connecte sur la page /acces-secours.</p>
  </div>;
  return <form action={action} onSubmit={keepValues(action)}>
    <input type="hidden" name="accountId" value={accountId} />
    <input type="hidden" name="scopeId" value={scopeId} />
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_9rem_auto] md:items-end">
      <div className="min-w-0"><label htmlFor={`secours-motif-${accountId}`} className={labelClass}>Motif (obligatoire)</label><input id={`secours-motif-${accountId}`} name="reason" required minLength={10} maxLength={300} autoComplete="off" placeholder="Ex. pas de compte Google, appel du camp" aria-describedby={error ? errorId : undefined} className={fieldClass(Boolean(error))} /></div>
      <div className="min-w-0"><label htmlFor={`secours-jours-${accountId}`} className={labelClass}>Durée (jours)</label><input id={`secours-jours-${accountId}`} name="days" type="number" min={1} max={30} defaultValue={7} required className={fieldClass()} /></div>
      <button type="submit" disabled={pending} className={`${toolButtonClass} min-h-12`}>{pending ? "Création…" : replaces ? "Remplacer le code" : "Délivrer un code"}</button>
    </div>
    {error && <p id={errorId} role="alert" className={errorTextClass}>{error}{state.reauth && <> <Link href="/login?next=/admin/acces" className="font-semibold underline">Se reconnecter</Link></>}</p>}
  </form>;
}
