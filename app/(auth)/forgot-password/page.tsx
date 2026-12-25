"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AuthAlert, AuthFrame, AuthTitle } from "@/components/auth/AuthFrame";
import { ArrowIcon, SpinnerIcon } from "@/components/portal/PortalIcons";
import { buttonDotClass, fieldClass, labelClass, primaryButtonClass } from "@/components/portal/form-styles";
import { requestAccessReset, type ForgotPasswordState } from "./actions";

const initialState: ForgotPasswordState = {};

export default function ForgotPasswordPage() {
  const [state, action, pending] = useActionState(requestAccessReset, initialState);
  return (
    <AuthFrame>
      <Link href="/login" className="text-[15px] font-semibold text-marine-900 underline-offset-4 hover:underline">← Retour à la connexion</Link>
      <div className="mt-6"><AuthTitle>Mot de passe oublié ?</AuthTitle></div>
      <p className="mt-4 text-[17px] leading-relaxed text-marine-800">Indiquez votre numéro de membre. La demande part à l’administration, qui vérifie votre identité. Aucun mot de passe n’est changé automatiquement.</p>

      {state.success ? (
        <div role="status" className="mt-7 rounded-[24px_24px_24px_8px] bg-marine-900 p-5 leading-7 text-sable-50">
          Si votre numéro correspond à un compte, la demande a été transmise à l’administration. Un responsable vérifiera votre identité et ouvrira la procédure de réinitialisation. Vous ne recevrez pas de nouveau mot de passe automatiquement.
        </div>
      ) : (
        <form action={action} className="mt-7 space-y-5">
          <div>
            <label htmlFor="username" className={labelClass}>Numéro de membre</label>
            <input id="username" name="username" required maxLength={40} autoComplete="username" placeholder="Ex. CVAV-2026-000123" aria-invalid={Boolean(state.fieldError)} className={fieldClass(Boolean(state.fieldError))} />
          </div>
          <div className="hidden" aria-hidden="true"><label htmlFor="website">Site web</label><input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>
          {state.error && <AuthAlert>{state.error}</AuthAlert>}
          <button disabled={pending} className={`${primaryButtonClass} w-full`}>
            <span>{pending ? "Transmission…" : "Demander l’aide d’un administrateur"}</span>
            <span className={buttonDotClass}>{pending ? <SpinnerIcon className="h-5 w-5 motion-safe:animate-spin" /> : <ArrowIcon className="h-5 w-5" />}</span>
          </button>
        </form>
      )}
    </AuthFrame>
  );
}
