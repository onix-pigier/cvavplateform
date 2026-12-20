"use client";

import { useActionState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { createPersonRecord, type CreatePersonState } from "@/app/admin/personnes/actions";
import { Notice, Panel } from "@/components/admin/AdminUi";
import { keepValues } from "@/components/admin/submit";
import { errorTextClass, fieldClass, labelClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";

const initialState: CreatePersonState = {};
type Props = { scopeType: string; scopeId: string; scopeName: string; listHref: Route };

export function CreatePersonForm({ scopeType, scopeId, scopeName, listHref }: Props) {
  const [state, action, pending] = useActionState(createPersonRecord, initialState);
  const field = (name: string) => {
    const error = state.errors?.[name];
    return { props: { id: name, name, "aria-invalid": Boolean(error) || undefined, "aria-describedby": error ? `${name}-erreur` : undefined, className: fieldClass(Boolean(error)) }, error: error && <p id={`${name}-erreur`} className={errorTextClass}>{error}</p> };
  };
  const firstName = field("firstName"), lastName = field("lastName"), birthDate = field("birthDate"), sex = field("sex"), phone = field("phone"), email = field("email");

  if (state.created) return <Panel><div role="status"><h2 className="text-[21px] font-extrabold text-marine-950">Membre enregistré</h2><p className="mt-1 text-[15px] leading-6">Sa fiche est visible dans « {scopeName} ». Ouvrez-la depuis la liste pour indiquer sa paroisse, son équipe ou sa fonction. Aucun compte de connexion n’a été créé.</p></div><Link href={listHref} className={`mt-4 ${toolButtonClass}`}>Voir les membres</Link></Panel>;

  const optional = <span className="font-normal">(facultatif)</span>;
  return <form action={action} onSubmit={keepValues(action)}>
    <input type="hidden" name="scopeType" value={scopeType} /><input type="hidden" name="scopeId" value={scopeId} />
    <Panel>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="min-w-0"><label htmlFor="firstName" className={labelClass}>Prénom(s)</label><input {...firstName.props} required maxLength={80} autoComplete="off" />{firstName.error}</div>
        <div className="min-w-0"><label htmlFor="lastName" className={labelClass}>Nom</label><input {...lastName.props} required maxLength={80} autoComplete="off" />{lastName.error}</div>
        <div className="min-w-0"><label htmlFor="birthDate" className={labelClass}>Date de naissance</label><input {...birthDate.props} type="date" required max={new Date().toISOString().slice(0, 10)} />{birthDate.error}</div>
        <div className="min-w-0"><label htmlFor="sex" className={labelClass}>Sexe</label><select {...sex.props} required defaultValue=""><option value="" disabled>Choisir</option><option value="F">Féminin</option><option value="M">Masculin</option></select>{sex.error}</div>
        <div className="min-w-0"><label htmlFor="phone" className={labelClass}>Téléphone {optional}</label><input {...phone.props} type="tel" maxLength={24} autoComplete="off" />{phone.error}</div>
        <div className="min-w-0"><label htmlFor="email" className={labelClass}>E-mail {optional}</label><input {...email.props} type="email" maxLength={160} autoComplete="off" />{email.error}</div>
      </div>
      <p className="mt-5 text-[15px] leading-6">La fiche sera enregistrée dans « {scopeName} ». Seuls les responsables de ce lieu verront ses coordonnées.</p>
      {state.error && <Notice tone="error" className="mt-5">{state.error}</Notice>}
      <div className="mt-6 flex flex-col gap-2 sm:flex-row"><button disabled={pending} className={toolButtonClass}>{pending ? "Enregistrement…" : "Enregistrer le membre"}</button><Link href={listHref} className={secondaryButtonClass}>Annuler</Link></div>
    </Panel>
  </form>;
}
