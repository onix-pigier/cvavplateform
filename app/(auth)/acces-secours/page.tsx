"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AuthAlert, AuthFrame, AuthTitle } from "@/components/auth/AuthFrame";
import { ArrowIcon, SpinnerIcon } from "@/components/portal/PortalIcons";
import { buttonDotClass, fieldClass, labelClass, primaryButtonClass } from "@/components/portal/form-styles";
import { recoveryLoginAction, type RecoveryLoginState } from "./actions";

const initialState: RecoveryLoginState = {};

/** Accès de secours des chefs sans compte Google : numéro de membre + code délivré par l'administrateur paroissial. */
export default function RecoveryLoginPage() {
  const [state, formAction, pending] = useActionState(recoveryLoginAction, initialState);
  return <AuthFrame>
    <Link href="/login" className="text-[15px] font-semibold text-marine-900 underline-offset-4 hover:underline">← Retour à la connexion</Link>
    <div className="mt-6"><AuthTitle>Accès de secours</AuthTitle></div>
    <p className="mt-4 text-[17px] leading-relaxed text-marine-800">Pour les responsables de section sans compte Google. Saisissez le code remis par votre administrateur paroissial : vous ferez l’appel des activités de votre équipe pendant 4 heures. Rien d’autre n’est accessible.</p>
    <form action={formAction} className="mt-7 space-y-5" noValidate>
      <div>
        <label htmlFor="secours-username" className={labelClass}>Numéro de membre</label>
        <input id="secours-username" name="username" autoComplete="username" required className={fieldClass()} />
      </div>
      <div>
        <label htmlFor="secours-code" className={labelClass}>Code de secours</label>
        <input id="secours-code" name="code" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} placeholder="ABCD-EFGH-JKMN" required className={`${fieldClass()} font-mono tracking-[0.12em]`} />
      </div>
      {state.error && <AuthAlert>{state.error}</AuthAlert>}
      <button type="submit" disabled={pending} className={`${primaryButtonClass} w-full`}>
        <span>{pending ? "Vérification…" : "Ouvrir l’accès de secours"}</span>
        <span className={buttonDotClass}>{pending ? <SpinnerIcon className="h-5 w-5 motion-safe:animate-spin" /> : <ArrowIcon className="h-5 w-5" />}</span>
      </button>
    </form>
    <p className="mt-6 text-[14px] leading-6 text-marine-700">Chaque connexion et chaque pointage sont enregistrés au nom de votre compte.</p>
  </AuthFrame>;
}
