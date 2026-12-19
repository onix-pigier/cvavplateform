"use client";

import Link from "next/link";
import { Suspense, useActionState, useState } from "react";
import type { Route } from "next";
import { useSearchParams } from "next/navigation";
import { GOOGLE_LOGIN_ERRORS } from "@/lib/google-auth/policy";
import { AuthAlert, AuthFrame, AuthTitle } from "@/components/auth/AuthFrame";
import { ArrowIcon, SpinnerIcon } from "@/components/portal/PortalIcons";
import { buttonDotClass, errorTextClass, fieldClass, labelClass, primaryButtonClass } from "@/components/portal/form-styles";
import { loginAction, type LoginState } from "./actions";

const initialState: LoginState = {};
const linkClass = "font-semibold text-marine-900 underline decoration-marine-900/30 underline-offset-4 hover:decoration-marine-900";

function GoogleMark() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z" /><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" /><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" /><path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" /></svg>;
}

function LoginForm() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "";
  const googleError = GOOGLE_LOGIN_ERRORS[searchParams.get("erreur") ?? ""];
  const [state, formAction, pending] = useActionState(loginAction, initialState);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [clientErrors, setClientErrors] = useState<LoginState["fieldErrors"]>({});
  const [dismissServerFieldErrors, setDismissServerFieldErrors] = useState(false);
  const usernameError = clientErrors?.username ?? (dismissServerFieldErrors ? undefined : state.fieldErrors?.username);
  const passwordError = clientErrors?.password ?? (dismissServerFieldErrors ? undefined : state.fieldErrors?.password);

  function clearFieldError(field: "username" | "password") {
    setDismissServerFieldErrors(true);
    setClientErrors((errors) => ({ ...errors, [field]: undefined }));
  }

  return (
    <AuthFrame photo>
      <AuthTitle>Heureux de vous retrouver.</AuthTitle>
      <p className="mt-4 max-w-[34rem] text-[17px] leading-relaxed text-marine-800">Militants : votre numéro de membre et votre mot de passe. Responsables : votre compte Google, plus bas.</p>

      <form action={formAction} onSubmit={() => setDismissServerFieldErrors(false)} className="mt-8 space-y-5">
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="username" className={labelClass}>Numéro de membre</label>
          <input
            id="username"
            name="username"
            type="text"
            required
            autoComplete="username"
            value={username}
            onChange={(event) => { setUsername(event.target.value); clearFieldError("username"); }}
            onInvalid={() => setClientErrors((errors) => ({ ...errors, username: "Saisissez votre numéro de membre." }))}
            aria-invalid={Boolean(usernameError)}
            aria-describedby={usernameError ? "username-error" : undefined}
            placeholder="Ex. CVAV-00125"
            className={fieldClass(Boolean(usernameError))}
          />
          {usernameError && <p id="username-error" className={errorTextClass}>{usernameError}</p>}
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="password" className={labelClass}>Mot de passe</label>
            <Link href={"/forgot-password" as Route} className={`text-[14px] ${linkClass}`}>Mot de passe oublié ?</Link>
          </div>
          <input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => { setPassword(event.target.value); clearFieldError("password"); }}
            onInvalid={() => setClientErrors((errors) => ({ ...errors, password: "Saisissez votre mot de passe." }))}
            aria-invalid={Boolean(passwordError)}
            aria-describedby={passwordError ? "password-error" : undefined}
            placeholder="Votre mot de passe"
            className={fieldClass(Boolean(passwordError))}
          />
          {passwordError && <p id="password-error" className={errorTextClass}>{passwordError}</p>}
        </div>

        {state.error && <AuthAlert>{state.error}</AuthAlert>}

        <button type="submit" disabled={pending} className={`${primaryButtonClass} w-full`}>
          <span>{pending ? "Connexion en cours…" : "Se connecter"}</span>
          <span className={buttonDotClass}>{pending ? <SpinnerIcon className="h-5 w-5 motion-safe:animate-spin" /> : <ArrowIcon className="h-5 w-5" />}</span>
        </button>
      </form>

      <div className="mt-8 flex items-center gap-3 text-[14px] font-medium text-marine-700" aria-hidden="true"><span className="h-px flex-1 bg-marine-900/15" />ou<span className="h-px flex-1 bg-marine-900/15" /></div>

      <section aria-label="Connexion des responsables" className="mt-6">
        {googleError && <div className="mb-4"><AuthAlert>{googleError}</AuthAlert></div>}
        <a href="/auth/google/start" className="flex min-h-[52px] w-full items-center justify-center gap-3 rounded-full border-2 border-marine-900/20 bg-white px-5 text-[16px] font-semibold text-marine-950 transition-colors hover:border-marine-900/50">
          <GoogleMark />
          Continuer avec Google
        </a>
        <p className="mt-3 text-[14px] leading-6 text-marine-700">Administrateurs, aumôniers et responsables de section : votre compte Google doit d’abord être lié, par l’invitation reçue ou depuis « Mes appareils ».</p>
        <p className="mt-2 text-[14px] leading-6 text-marine-700">Responsable de section sans compte Google ? <Link href={"/acces-secours" as Route} className={linkClass}>Accès de secours</Link></p>
      </section>

      <p className="mt-8 border-t border-marine-900/15 pt-5 text-[14px] leading-6 text-marine-700">Pas encore membre ? <Link href={"/pre-inscription" as Route} className={linkClass}>Demander une adhésion</Link>. Un souci d’accès : le responsable CV-AV de votre paroisse.</p>
    </AuthFrame>
  );
}

export default function LoginPage() {
  return <Suspense fallback={<main className="portail min-h-screen" aria-label="Chargement de la connexion" />}><LoginForm /></Suspense>;
}
