"use client";

import { useActionState } from "react";
import { changeOwnPassword, type OwnPasswordState } from "@/app/espace/mot-de-passe/actions";
import { Notice } from "@/components/admin/AdminUi";
import { errorTextClass, fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

const initial: OwnPasswordState = {};
const fields = [
  { name: "current", label: "Mot de passe actuel", autoComplete: "current-password", help: null },
  { name: "password", label: "Nouveau mot de passe", autoComplete: "new-password", help: "12 caractères au minimum. Une phrase facile à retenir convient très bien." },
  { name: "confirmation", label: "Nouveau mot de passe, une seconde fois", autoComplete: "new-password", help: null },
] as const;

export function PasswordForm({ username }: { username: string }) {
  const [state, action, pending] = useActionState(changeOwnPassword, initial);
  return (
    <form action={action} className="grid max-w-md gap-5">
      {/* Pour que le gestionnaire de mots de passe du navigateur mette à jour le bon compte. */}
      <input type="text" name="username" value={username} readOnly hidden autoComplete="username" />
      {fields.map(({ name, label, autoComplete, help }) => {
        const error = state.errors?.[name];
        const describedBy = [help && `${name}-aide`, error && `${name}-erreur`].filter(Boolean).join(" ") || undefined;
        return (
          <div key={name}>
            <label htmlFor={name} className={labelClass}>{label}</label>
            <input id={name} name={name} type="password" required minLength={name === "current" ? undefined : 12} maxLength={128} autoComplete={autoComplete} aria-invalid={Boolean(error)} aria-describedby={describedBy} className={fieldClass(Boolean(error))} />
            {help && <p id={`${name}-aide`} className="mt-2 text-[14px] text-marine-700">{help}</p>}
            {error && <p id={`${name}-erreur`} role="alert" className={errorTextClass}>{error}</p>}
          </div>
        );
      })}
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.changed && <Notice tone="success">Votre mot de passe est changé. Vos autres appareils ont été déconnectés.</Notice>}
      <button disabled={pending} className={`${toolButtonClass} min-h-12 justify-self-start`}>{pending ? "Enregistrement…" : "Changer mon mot de passe"}</button>
    </form>
  );
}
