"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveGoogleSettingsAction, type GoogleSettingsState } from "@/app/admin/acces/actions";
import { Notice, ScopeInputs } from "@/components/admin/AdminUi";
import { FormField } from "@/components/admin/FormField";
import { keepValues } from "@/components/admin/submit";
import { checkboxClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

type Settings = { allowedGoogleDomains: string[]; googleDomainRoles: string[]; staffPasswordLoginDisabled: boolean; unlinkedStaff: number };
const idle: GoogleSettingsState = { status: "idle" };
const optionClass = "flex min-h-11 items-center gap-3 text-[15px] leading-6";

export function GoogleSettingsForm({ assignment, settings, roles }: { assignment: { roleCode: string; scopeId: string | null }; settings: Settings; roles: { code: string; label: string }[] }) {
  const [state, action, pending] = useActionState(saveGoogleSettingsAction, idle);
  const { allowedGoogleDomains, googleDomainRoles, staffPasswordLoginDisabled, unlinkedStaff } = settings;
  const domains = allowedGoogleDomains.join("\n");
  return <form action={action} onSubmit={keepValues(action)} className="grid gap-6">
    <ScopeInputs assignment={assignment} />
    <FormField name="domains" label="Domaines Google acceptés" optional errors={state.fieldErrors} className="max-w-xl" hint="Un par ligne, par exemple diocesedaloa.org. Vide : toute adresse Google invitée est acceptée.">{(props) => <textarea key={domains} {...props} rows={3} defaultValue={domains} autoComplete="off" spellCheck={false} />}</FormField>
    <fieldset>
      <legend className={labelClass}>Rôles qui doivent utiliser ces domaines</legend>
      <div className="grid gap-x-6 sm:grid-cols-2">{roles.map(({ code, label }) => <label key={code} className={optionClass}><input type="checkbox" name="domainRoles" value={code} defaultChecked={googleDomainRoles.includes(code)} className={checkboxClass} /><span>{label}</span></label>)}</div>
    </fieldset>
    <div>
      <label className={optionClass}><input type="checkbox" name="passwordDisabled" defaultChecked={staffPasswordLoginDisabled} aria-describedby="mot-de-passe-aide" className={checkboxClass} /><span>Refuser le mot de passe à tout l’encadrement : connexion avec Google seulement</span></label>
      <p id="mot-de-passe-aide" className="text-[14px] leading-snug">{unlinkedStaff ? `${unlinkedStaff} ${unlinkedStaff > 1 ? "comptes d’encadrement ne sont pas encore liés" : "compte d’encadrement n’est pas encore lié"} à Google.` : "Tous les comptes d’encadrement sont liés à Google."}</p>
    </div>
    {state.status !== "idle" && <Notice tone={state.status}>{state.message}{state.reauth && <> <Link href="/login?next=/admin/acces" className="font-semibold underline">Se reconnecter</Link></>}</Notice>}
    <div><button disabled={pending} className={toolButtonClass}>{pending ? "Enregistrement…" : "Enregistrer les règles"}</button></div>
  </form>;
}
