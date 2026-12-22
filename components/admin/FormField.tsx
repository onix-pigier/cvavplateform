import type { ReactNode } from "react";
import { errorTextClass, fieldClass, labelClass } from "@/components/portal/form-styles";

type ControlProps = { id: string; name: string; className: string; "aria-invalid"?: true; "aria-describedby"?: string };

/** Libellé, champ et erreur liés entre eux ; le champ reçoit ses attributs communs. */
export function FormField({ name, label, errors, optional = false, hint, className = "", children }: { name: string; label: string; errors?: Record<string, string>; optional?: boolean; hint?: ReactNode; className?: string; children: (props: ControlProps) => ReactNode }) {
  const error = errors?.[name];
  const describedBy = [hint && `${name}-aide`, error && `${name}-erreur`].filter(Boolean).join(" ");
  return <div className={`min-w-0 ${className}`}>
    <label htmlFor={name} className={labelClass}>{label}{optional && <span className="font-normal"> (facultatif)</span>}</label>
    {children({ id: name, name, className: fieldClass(Boolean(error)), "aria-invalid": error ? true : undefined, "aria-describedby": describedBy || undefined })}
    {hint && <p id={`${name}-aide`} className="mt-2 text-[14px] leading-snug">{hint}</p>}
    {error && <p id={`${name}-erreur`} className={errorTextClass}>{error}</p>}
  </div>;
}

/** Identité d'une personne nouvelle : mêmes champs pour un membre et pour l'encadrement. */
export function IdentityFields({ errors, onBirthDate }: { errors?: Record<string, string>; onBirthDate?: (value: string) => void }) {
  return <div className="grid gap-5 sm:grid-cols-2">
    <FormField name="firstName" label="Prénom(s)" errors={errors}>{(props) => <input {...props} required maxLength={80} autoComplete="off" />}</FormField>
    <FormField name="lastName" label="Nom" errors={errors}>{(props) => <input {...props} required maxLength={80} autoComplete="off" />}</FormField>
    <FormField name="birthDate" label="Date de naissance" errors={errors}>{(props) => <input {...props} type="date" required max={new Date().toISOString().slice(0, 10)} onChange={(event) => onBirthDate?.(event.target.value)} />}</FormField>
    <FormField name="sex" label="Sexe" errors={errors}>{(props) => <select {...props} required defaultValue=""><option value="" disabled>Choisir</option><option value="F">Féminin</option><option value="M">Masculin</option></select>}</FormField>
    <FormField name="phone" label="Téléphone" optional errors={errors}>{(props) => <input {...props} type="tel" maxLength={24} autoComplete="off" />}</FormField>
    <FormField name="email" label="E-mail" optional errors={errors}>{(props) => <input {...props} type="email" maxLength={160} autoComplete="off" />}</FormField>
  </div>;
}
