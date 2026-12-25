"use client";

import { useActionState } from "react";
import { updateOwnContact, type UpdatePersonState } from "@/app/admin/personnes/actions";
import { Notice } from "@/components/admin/AdminUi";
import { errorTextClass, fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

const initial: UpdatePersonState = {};
type Props = { phone: string | null; email: string | null; addressLine: string | null; addressCity: string | null; addressPostalCode: string | null };
const fields = [
  { name: "phone", label: "Téléphone", type: "tel", maxLength: 24, autoComplete: "tel" },
  { name: "email", label: "E-mail", type: "email", maxLength: 160, autoComplete: "email" },
  { name: "addressLine", label: "Adresse", type: "text", maxLength: 180, autoComplete: "street-address", wide: true },
  { name: "addressCity", label: "Ville ou commune", type: "text", maxLength: 100, autoComplete: "address-level2" },
  { name: "addressPostalCode", label: "Code postal", type: "text", maxLength: 20, autoComplete: "postal-code" },
] as const;

export function OwnContactForm(current: Props) {
  const [state, action, pending] = useActionState(updateOwnContact, initial);
  return (
    <form action={action} className="grid gap-5">
      <div className="grid gap-5 sm:grid-cols-2">{fields.map(({ name, label, ...field }) => {
        const error = state.errors?.[name];
        return (
          <div key={name} className={"wide" in field ? "sm:col-span-2" : ""}>
            <label htmlFor={`contact-${name}`} className={labelClass}>{label}</label>
            <input id={`contact-${name}`} name={name} type={field.type} maxLength={field.maxLength} autoComplete={field.autoComplete} defaultValue={state.values?.[name] ?? current[name] ?? ""} aria-invalid={Boolean(error)} aria-describedby={error ? `contact-${name}-erreur` : undefined} className={fieldClass(Boolean(error))} />
            {error && <p id={`contact-${name}-erreur`} role="alert" className={errorTextClass}>{error}</p>}
          </div>
        );
      })}</div>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.updated && <Notice tone="success">Vos coordonnées ont été enregistrées.</Notice>}
      <button disabled={pending} className={`${toolButtonClass} min-h-12 justify-self-start`}>{pending ? "Enregistrement…" : "Enregistrer mes coordonnées"}</button>
    </form>
  );
}
