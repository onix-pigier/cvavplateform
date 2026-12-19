"use client";

import { useActionState } from "react";
import { AuthAlert, AuthFrame, AuthTitle } from "@/components/auth/AuthFrame";
import { ArrowIcon, SpinnerIcon } from "@/components/portal/PortalIcons";
import { buttonDotClass, fieldClass, labelClass, primaryButtonClass } from "@/components/portal/form-styles";
import { changeInitialPassword, type ChangePasswordState } from "./actions";

const initialState: ChangePasswordState = {};

export default function ChangeInitialPasswordPage() {
  const [state, action, pending] = useActionState(changeInitialPassword, initialState);
  return (
    <AuthFrame>
      <AuthTitle>Choisissez votre mot de passe</AuthTitle>
      <p className="mt-4 text-[17px] leading-relaxed text-marine-800">Votre secret temporaire a été utilisé et ne fonctionnera plus. Définissez un mot de passe personnel pour accéder à votre espace.</p>
      <form action={action} className="mt-7 space-y-5">
        <div>
          <label htmlFor="password" className={labelClass}>Nouveau mot de passe</label>
          <input id="password" name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" aria-describedby="password-help" className={fieldClass()} />
          <p id="password-help" className="mt-2 text-[14px] text-marine-700">12 caractères minimum.</p>
        </div>
        <div>
          <label htmlFor="confirmation" className={labelClass}>Confirmer le mot de passe</label>
          <input id="confirmation" name="confirmation" type="password" required minLength={12} maxLength={128} autoComplete="new-password" className={fieldClass()} />
        </div>
        {state.error && <AuthAlert>{state.error}</AuthAlert>}
        <button disabled={pending} className={`${primaryButtonClass} w-full`}>
          <span>{pending ? "Enregistrement…" : "Enregistrer et continuer"}</span>
          <span className={buttonDotClass}>{pending ? <SpinnerIcon className="h-5 w-5 motion-safe:animate-spin" /> : <ArrowIcon className="h-5 w-5" />}</span>
        </button>
      </form>
    </AuthFrame>
  );
}
