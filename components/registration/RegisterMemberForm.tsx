"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { registerMemberAction, type RegisterMemberState } from "@/app/admin/personnes/actions";
import { AccountCreated } from "@/components/admin/AccountCreated";
import { Notice, Panel, ScopeInputs } from "@/components/admin/AdminUi";
import { FormField, IdentityFields } from "@/components/admin/FormField";
import { deaneryLabel } from "@/components/admin/format";
import { keepValues } from "@/components/admin/submit";
import { fieldClass, labelClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";
import { guardianRelationships } from "@/components/registration/guardian";
import { adminHref } from "@/lib/admin/nav";
import { isUnder18 } from "@/lib/members/age";

type Deanery = { deaneryId: string; deaneryName: string; parishes: { id: string; name: string }[] };
type Props = {
  assignment: { roleCode: string; scopeId: string | null };
  deaneries: Deanery[];
  branches: { id: string; name: string }[];
  /** Paroisse choisie d'avance, quand on vient de sa page. */
  parishId?: string;
};
const idle: RegisterMemberState = { status: "idle" };

export function RegisterMemberForm({ assignment, deaneries, branches, parishId }: Props) {
  const [state, action, pending] = useActionState(registerMemberAction, idle);
  const [minor, setMinor] = useState(false);
  const [deaneryId, setDeaneryId] = useState("");
  const { created, duplicates = [], fieldErrors: errors } = state;
  const personHref = (id: string): Route => adminHref(assignment, `/admin/personnes/${encodeURIComponent(id)}`);

  if (created) return <AccountCreated title="Membre inscrit" intro={`${created.name}, paroisse ${created.parishName}. Son compte de connexion est prêt.`} name={created.name} username={created.username} temporaryPassword={created.temporaryPassword}>
    {/* Lien ordinaire : recharger la page vide le formulaire et efface le mot de passe. */}
    <a href={adminHref(assignment, "/admin/personnes/nouvelle", { parishId })} className={toolButtonClass}>Inscrire un autre membre</a>
    <Link href={personHref(created.personId)} className={secondaryButtonClass}>Ouvrir sa fiche</Link>
  </AccountCreated>;

  const shown = deaneryId ? deaneries.filter((deanery) => deanery.deaneryId === deaneryId) : deaneries;
  const parishes = deaneries.flatMap((deanery) => deanery.parishes);
  const onlyParish = parishes.length === 1 ? parishes[0] : undefined;
  const preselected = shown.some((deanery) => deanery.parishes.some((parish) => parish.id === parishId)) ? parishId : "";
  return <form action={action} onSubmit={keepValues(action)}>
    {/* Sans JavaScript : tuteur toujours visible, et un seul choix de paroisse, déjà rangé par doyenné. */}
    <noscript><style>{"[data-tuteur][hidden]{display:block!important}[data-doyenne]{display:none}"}</style></noscript>
    <ScopeInputs assignment={assignment} />
    <div className="grid gap-6">
      <Panel id="identite" title="Identité"><IdentityFields errors={errors} onBirthDate={(value) => setMinor(isUnder18(new Date(value)))} /></Panel>

      <div data-tuteur hidden={!minor}><Panel id="tuteur" title="Parent ou tuteur" shape="b" intro="Obligatoire pour une personne de moins de 18 ans.">
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField name="guardianFirstName" label="Prénom(s) du tuteur" errors={errors}>{(props) => <input {...props} required={minor} maxLength={80} autoComplete="off" />}</FormField>
          <FormField name="guardianLastName" label="Nom du tuteur" errors={errors}>{(props) => <input {...props} required={minor} maxLength={80} autoComplete="off" />}</FormField>
          <FormField name="guardianPhone" label="Téléphone du tuteur" errors={errors}>{(props) => <input {...props} type="tel" required={minor} maxLength={24} autoComplete="off" />}</FormField>
          <FormField name="guardianRelationship" label="Lien avec le jeune" errors={errors}>{(props) => <select {...props} required={minor} defaultValue=""><option value="">Choisir</option>{guardianRelationships.map((label) => <option key={label}>{label}</option>)}</select>}</FormField>
          <FormField name="guardianEmail" label="E-mail du tuteur" optional errors={errors}>{(props) => <input {...props} type="email" maxLength={160} autoComplete="off" />}</FormField>
        </div>
      </Panel></div>

      <Panel id="place" title="Paroisse et branche" shape="c">
        <div className="grid gap-5 sm:grid-cols-2">
          {deaneries.length > 1 && <div data-doyenne className="min-w-0"><label htmlFor="doyenne" className={labelClass}>Doyenné</label><select id="doyenne" value={deaneryId} onChange={(event) => setDeaneryId(event.target.value)} className={fieldClass()}><option value="">Tous les doyennés</option>{deaneries.map((deanery) => <option key={deanery.deaneryId} value={deanery.deaneryId}>{deaneryLabel(deanery.deaneryName)}</option>)}</select></div>}
          {onlyParish
            ? <div className="min-w-0"><p className={labelClass}>Paroisse</p><p className="mt-2 flex min-h-12 items-center text-[17px] font-bold text-marine-950">{onlyParish.name}</p><input type="hidden" name="parishId" value={onlyParish.id} /></div>
            : <FormField name="parishId" label="Paroisse" errors={errors}>{(props) => <select key={deaneryId} {...props} required defaultValue={preselected}><option value="" disabled>Choisir une paroisse</option>{shown.map((deanery) => <optgroup key={deanery.deaneryId} label={deaneryLabel(deanery.deaneryName)}>{deanery.parishes.map((parish) => <option key={parish.id} value={parish.id}>{parish.name}</option>)}</optgroup>)}</select>}</FormField>}
          <FormField name="gradeId" label="Branche" errors={errors}>{(props) => <select {...props} defaultValue=""><option value="">Sans branche pour l’instant</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select>}</FormField>
        </div>
        {state.status === "error" && <Notice tone="error" className="mt-5">
          <p>{state.message ?? "Vérifiez les champs signalés."}</p>
          {duplicates.length > 0 && <ul>{duplicates.map((person, index) => <li key={person.personId ?? index}>{person.personId ? <Link href={personHref(person.personId)} className="inline-flex min-h-11 items-center underline underline-offset-4">Ouvrir la fiche de {person.name}</Link> : person.name}, {person.place}</li>)}</ul>}
        </Notice>}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row"><button disabled={pending} className={toolButtonClass}>{pending ? "Inscription…" : "Inscrire le membre"}</button><Link href={adminHref(assignment, "/admin/personnes")} className={secondaryButtonClass}>Annuler</Link></div>
      </Panel>
    </div>
  </form>;
}
