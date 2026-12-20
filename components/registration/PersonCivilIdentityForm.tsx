"use client";

import { useActionState, type ComponentProps } from "react";
import { updatePersonCivilIdentity, type UpdatePersonState } from "@/app/admin/personnes/actions";
import { Notice } from "@/components/admin/AdminUi";
import { keepValues } from "@/components/admin/submit";
import { errorTextClass, fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

const initial: UpdatePersonState = {};
type Props = { personId: string; role: string; scopeId: string; firstName: string; lastName: string; birthDate: Date; guardian?: { id: string; firstName: string; lastName: string } };

export function PersonCivilIdentityForm({ personId, role, scopeId, firstName, lastName, birthDate, guardian }: Props) {
  const [state, action, pending] = useActionState(updatePersonCivilIdentity, initial);
  const field = (id: string, name: string, label: string, props: ComponentProps<"input">) => {
    const error = state.errors?.[name];
    return <div className="min-w-0"><label htmlFor={id} className={labelClass}>{label}</label><input id={id} name={name} required maxLength={80} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? `${id}-erreur` : undefined} className={fieldClass(Boolean(error))} {...props} />{error && <p id={`${id}-erreur`} className={errorTextClass}>{error}</p>}</div>;
  };
  return <form action={action} onSubmit={keepValues(action)} className="grid gap-5">
    <input type="hidden" name="personId" value={personId} /><input type="hidden" name="role" value={role} /><input type="hidden" name="scopeId" value={scopeId} />
    {field("civil-first-name", "firstName", "Prénom(s)", { defaultValue: firstName })}
    {field("civil-last-name", "lastName", "Nom", { defaultValue: lastName })}
    {field("civil-birth-date", "birthDate", "Date de naissance", { type: "date", max: new Date().toISOString().slice(0, 10), defaultValue: birthDate.toISOString().slice(0, 10) })}
    {guardian && <fieldset className="grid gap-5 border-t border-marine-900/10 pt-4"><legend className="sr-only">Représentant légal</legend><input type="hidden" name="guardianId" value={guardian.id} />
      {field("guardian-first-name", "guardianFirstName", "Prénom(s) du représentant légal", { defaultValue: guardian.firstName })}
      {field("guardian-last-name", "guardianLastName", "Nom du représentant légal", { defaultValue: guardian.lastName })}
    </fieldset>}
    {state.error && <Notice tone="error">{state.error}</Notice>}{state.updated && <Notice tone="success">La fiche est à jour. Le changement est inscrit dans le journal.</Notice>}
    <button disabled={pending} className={`${toolButtonClass} justify-self-start`}>{pending ? "Enregistrement…" : "Enregistrer les corrections"}</button>
  </form>;
}
