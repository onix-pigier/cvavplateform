"use client";

import Link from "next/link";
import { useActionState } from "react";
import { issueRecoveryAction, type RecoveryIssueState } from "@/app/admin/acces/actions";
import { CopyButton } from "@/components/registration/CopyButton";

const initialState: RecoveryIssueState = {};
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" });
const input = "min-h-11 rounded-xl border border-outline-variant bg-surface px-3 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm";

/** Motif et durée, puis affichage unique du code de secours. */
export function RecoveryAccessForm({ accountId, name, scopeId, replaces }: { accountId: string; name: string; scopeId: string; replaces: boolean }) {
  const [state, action, pending] = useActionState(issueRecoveryAction, initialState);
  const errorId = `secours-erreur-${accountId}`;
  if (state.code && state.accountId === accountId) {
    return <div role="status" className="grid gap-2 rounded-xl bg-surface-container-low p-3 text-sm">
      <p className="font-medium text-primary">Code de secours de {name}, valable jusqu’au {dateFormat.format(new Date(state.expiresAt!))} :</p>
      <code className="block rounded-lg bg-surface px-3 py-2 font-mono text-lg tracking-[0.14em]">{state.code}</code>
      <div className="flex flex-wrap items-center gap-2"><CopyButton text={state.code} label="Copier le code" /><span className="text-xs text-on-surface-variant">Remettez-le en main propre ou par message direct, avec son numéro de membre. Il ne sera plus affiché. Connexion sur /acces-secours.</span></div>
    </div>;
  }
  return <form action={action} className="grid gap-2 sm:grid-cols-[1fr_8rem_auto] sm:items-start">
    <input type="hidden" name="accountId" value={accountId} />
    <input type="hidden" name="scopeId" value={scopeId} />
    <label className="grid gap-1 text-sm">
      <span className="font-medium text-on-surface">Motif (obligatoire)</span>
      <input name="reason" required minLength={10} maxLength={300} autoComplete="off" placeholder="Ex. pas de smartphone Android, appel du camp de Pâques" aria-describedby={state.error && state.accountId === accountId ? errorId : undefined} className={input} />
    </label>
    <label className="grid gap-1 text-sm">
      <span className="font-medium text-on-surface">Durée (jours)</span>
      <input name="days" type="number" min={1} max={30} defaultValue={7} required className={input} />
    </label>
    <button type="submit" disabled={pending} className="min-h-11 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary disabled:opacity-60 sm:mt-6">{pending ? "Création…" : replaces ? "Remplacer le code" : "Délivrer un code"}</button>
    {state.error && state.accountId === accountId && <p id={errorId} className="text-sm text-error sm:col-span-3">{state.error}{state.reauth && <> <Link href="/login?next=/admin/acces" className="font-semibold underline">Se reconnecter</Link></>}</p>}
  </form>;
}
