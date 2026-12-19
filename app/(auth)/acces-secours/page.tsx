"use client";

import Link from "next/link";
import { useActionState } from "react";
import { recoveryLoginAction, type RecoveryLoginState } from "./actions";

const initialState: RecoveryLoginState = {};
const field = "mt-2 min-h-12 w-full rounded-xl border border-outline bg-surface-container-lowest px-4 text-base text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30";

/** Accès de secours des chefs sans compte Google : numéro de membre + code délivré par l'administrateur paroissial. */
export default function RecoveryLoginPage() {
  const [state, formAction, pending] = useActionState(recoveryLoginAction, initialState);
  return <main className="flex min-h-screen items-center justify-center bg-sand p-4 text-on-surface">
    <section className="w-full max-w-md rounded-feature border border-outline-variant bg-surface-container-lowest p-7">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">Chefs sans compte Google</p>
      <h1 className="mt-2 font-headline-lg text-headline-lg text-primary">Accès de secours</h1>
      <p className="mt-3 leading-7 text-on-surface-variant">Saisissez le code remis par votre administrateur paroissial. Vous pourrez faire l’appel des activités de votre équipe pendant 4 heures ; rien d’autre n’est accessible.</p>
      <form action={formAction} className="mt-6 grid gap-4" noValidate>
        <label className="text-sm font-semibold text-on-surface">Numéro de membre
          <input name="username" autoComplete="username" required className={field} />
        </label>
        <label className="text-sm font-semibold text-on-surface">Code de secours
          <input name="code" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} placeholder="ABCD-EFGH-JKMN" required className={`${field} font-mono tracking-[0.12em]`} />
        </label>
        {state.error && <p role="alert" className="rounded-xl bg-error-container px-4 py-3 text-sm text-on-error-container">{state.error}</p>}
        <button type="submit" disabled={pending} className="min-h-12 rounded-full bg-primary px-6 font-semibold text-on-primary hover:bg-primary/90 disabled:opacity-60">{pending ? "Vérification…" : "Ouvrir l’accès de secours"}</button>
      </form>
      <p className="mt-6 text-sm text-on-surface-variant">Chaque connexion et chaque pointage sont enregistrés au nom de votre compte. <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">Retour à la connexion</Link></p>
    </section>
  </main>;
}
