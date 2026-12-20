"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { createPersonMandate, type MandateState } from "@/app/admin/personnes/actions";
import { Notice } from "@/components/admin/AdminUi";
import { keepValues } from "@/components/admin/submit";
import { errorTextClass, fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

type ScopeOption = { type: "DIOCESE" | "DOYENNE" | "PAROISSE" | "SECTION" | "EQUIPE"; id: string; name: string; path: string };
type FonctionOption = { code: string; label: string };
type Props = {
  personId: string;
  role: "SUPER_ADMIN" | "ADMIN_DOYENNE" | "ADMIN_PAROISSE";
  actorScopeId: string | null;
  scopes: ScopeOption[];
  fonctions: FonctionOption[];
  returnHref: string;
  today: string;
};

const initialState: MandateState = {};

export function CreateMandateForm({ personId, role, actorScopeId, scopes, fonctions, returnHref, today }: Props) {
  const [state, action, pending] = useActionState(createPersonMandate, initialState);
  const [fonctionCode, setFonctionCode] = useState("");
  const [scopeKey, setScopeKey] = useState("");
  const [scopeType, scopeId] = scopeKey.split("|");

  const isChaplain = fonctionCode === "AUMONIER";

  if (state.created) return <Notice tone="success">Fonction enregistrée. Elle ne donne pas de compte de connexion. <Link href={returnHref as Route} className="underline underline-offset-4">Revoir la fiche</Link></Notice>;

  return <form action={action} onSubmit={keepValues(action)}>
    <input type="hidden" name="personId" value={personId} />
    <input type="hidden" name="role" value={role} />
    <input type="hidden" name="actorScopeId" value={actorScopeId ?? ""} />
    <input type="hidden" name="scopeType" value={scopeType ?? ""} /><input type="hidden" name="scopeId" value={scopeId ?? ""} />
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="min-w-0"><label htmlFor="mandate-function" className={labelClass}>Fonction</label><select id="mandate-function" name="fonctionCode" required value={fonctionCode} onChange={(event) => setFonctionCode(event.target.value)} disabled={fonctions.length === 0} className={fieldClass()}><option value="" disabled>Choisir une fonction</option>{fonctions.map((fonction) => <option key={fonction.code} value={fonction.code}>{fonction.code === "CHEF_SECTION" ? `${fonction.label} d’une section` : fonction.label}</option>)}</select></div>
      <div className="min-w-0"><label htmlFor="mandate-scope" className={labelClass}>Pour quel lieu</label><select id="mandate-scope" required disabled={scopes.length === 0} value={scopeKey} onChange={(event) => setScopeKey(event.target.value)} className={fieldClass()}><option value="" disabled>Choisir un lieu</option>{scopes.map((scope) => <option key={`${scope.type}:${scope.id}`} value={`${scope.type}|${scope.id}`}>{scope.path}</option>)}</select></div>
      <div className="min-w-0"><label htmlFor="mandate-start" className={labelClass}>Début</label><input id="mandate-start" type="date" name="startDate" required defaultValue={today} aria-describedby={state.errors?.startDate ? "mandate-start-erreur" : undefined} className={fieldClass(Boolean(state.errors?.startDate))} />{state.errors?.startDate && <p id="mandate-start-erreur" className={errorTextClass}>{state.errors.startDate}</p>}</div>
      <div className="min-w-0"><label htmlFor="mandate-end" className={labelClass}>Fin prévue <span className="font-normal">(facultatif)</span></label><input id="mandate-end" type="date" name="endDate" aria-describedby={state.errors?.endDate ? "mandate-end-erreur" : undefined} className={fieldClass(Boolean(state.errors?.endDate))} />{state.errors?.endDate && <p id="mandate-end-erreur" className={errorTextClass}>{state.errors.endDate}</p>}</div>
      {isChaplain && <div className="min-w-0 sm:col-span-2"><label htmlFor="mandate-reference" className={labelClass}>Référence de la nomination</label><input id="mandate-reference" name="appointmentReference" required maxLength={160} aria-describedby="mandate-reference-aide" className={fieldClass()} /><p id="mandate-reference-aide" className="mt-2 text-[14px] leading-snug">Référence du décret ou de la décision du diocèse déjà prise.</p></div>}
    </div>
    {state.error && <Notice tone="error" className="mt-4">{state.error}</Notice>}
    <button disabled={pending || !scopes.length || !fonctions.length} className={`mt-5 ${toolButtonClass}`}>{pending ? "Enregistrement…" : "Enregistrer la fonction"}</button>
  </form>;
}
