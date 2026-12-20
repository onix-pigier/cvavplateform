"use client";

import { useActionState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { createTeamLeadership, type TeamLeadershipState } from "@/app/admin/personnes/actions";
import { Notice } from "@/components/admin/AdminUi";
import { keepValues } from "@/components/admin/submit";
import { fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

const initialState: TeamLeadershipState = {};

export function CreateTeamLeadershipForm({ personId, personName, actorScopeId, teams, returnHref }: {
  personId: string;
  personName: string;
  actorScopeId: string;
  teams: { id: string; name: string; sectionName: string }[];
  returnHref: string;
}) {
  const [state, action, pending] = useActionState(createTeamLeadership, initialState);
  if (state.created) return <Notice tone="success">C’est enregistré : {personName} encadre cette équipe. Pour lui ouvrir un accès, allez dans « Accès des responsables ». <Link href={returnHref as Route} className="underline underline-offset-4">Revoir la fiche</Link></Notice>;
  if (!teams.length) return <Notice>Aucune équipe n’est ouverte dans votre paroisse. Contactez l’administration diocésaine.</Notice>;

  return <form action={action} onSubmit={keepValues(action)}>
    <input type="hidden" name="personId" value={personId} />
    <input type="hidden" name="actorScopeId" value={actorScopeId} />
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="min-w-0"><label htmlFor="leadership-team" className={labelClass}>Équipe</label><select id="leadership-team" name="teamId" required defaultValue="" className={fieldClass()}><option value="" disabled>Choisir une équipe</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name} ({team.sectionName})</option>)}</select></div>
      <div className="min-w-0"><label htmlFor="leadership-role" className={labelClass}>En tant que</label><select id="leadership-role" name="role" required defaultValue="LEADER" className={fieldClass()}><option value="LEADER">Responsable</option><option value="ASSISTANT">Assistant</option></select></div>
    </div>
    {state.error && <Notice tone="error" className="mt-4">{state.error}</Notice>}
    <button disabled={pending} className={`mt-5 ${toolButtonClass}`}>{pending ? "Enregistrement…" : "Désigner cette personne"}</button>
  </form>;
}
