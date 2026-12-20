"use client";

import Link from "next/link";
import type { Route } from "next";
import { useActionState, useMemo, useState } from "react";
import { createPersonMembership, type CreateMembershipState } from "@/app/admin/personnes/actions";
import { Notice } from "@/components/admin/AdminUi";
import { keepValues } from "@/components/admin/submit";
import { errorTextClass, fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

type SectionOption = { id: string; name: string; teams: { id: string; name: string }[] };
type Props = {
  personId: string;
  role: "ADMIN_PAROISSE" | "CHEF";
  scopeId: string;
  sections: SectionOption[];
  fixedTeamId?: string;
  fixedTeamName?: string;
  returnHref: string;
};

const initialState: CreateMembershipState = {};

export function CreateMembershipForm({ personId, role, scopeId, sections, fixedTeamId, fixedTeamName, returnHref }: Props) {
  const [state, action, pending] = useActionState(createPersonMembership, initialState);
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? "");
  const currentSection = useMemo(() => sections.find((section) => section.id === sectionId), [sections, sectionId]);

  if (state.created) return <Notice tone="success">C’est enregistré pour l’année en cours. <Link href={returnHref as Route} className="underline underline-offset-4">Revoir la fiche</Link></Notice>;
  if (!sections.length) return <Notice>Contactez l’administration diocésaine.</Notice>;

  return <form action={action} onSubmit={keepValues(action)}>
    <input type="hidden" name="personId" value={personId} />
    <input type="hidden" name="role" value={role} />
    <input type="hidden" name="scopeId" value={scopeId} />
    {fixedTeamId && <input type="hidden" name="teamId" value={fixedTeamId} />}
    {role === "ADMIN_PAROISSE" ? <div className="grid gap-5 sm:grid-cols-2">
      <div className="min-w-0"><label htmlFor="membership-section" className={labelClass}>Section</label><select id="membership-section" name="sectionId" required value={sectionId} onChange={(event) => setSectionId(event.target.value)} aria-describedby={state.errors?.sectionId ? "membership-section-erreur" : undefined} className={fieldClass(Boolean(state.errors?.sectionId))}><option value="" disabled>Choisir une section</option>{sections.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}</select>{state.errors?.sectionId && <p id="membership-section-erreur" className={errorTextClass}>{state.errors.sectionId}</p>}</div>
      <div className="min-w-0"><label htmlFor="membership-team" className={labelClass}>Équipe <span className="font-normal">(facultatif)</span></label><select id="membership-team" name="teamId" disabled={!currentSection?.teams.length} defaultValue="" key={sectionId} className={fieldClass()}><option value="">Sans équipe pour l’instant</option>{currentSection?.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></div>
    </div> : <p className="text-[15px] leading-6">La personne rejoindra votre équipe : <strong className="text-marine-950">{fixedTeamName}</strong>.<input type="hidden" name="sectionId" value={sections[0]?.id ?? ""} /></p>}
    {state.error && <Notice tone="error" className="mt-4">{state.error}</Notice>}
    <button disabled={pending || (role === "CHEF" && !fixedTeamId)} className={`mt-5 ${toolButtonClass}`}>{pending ? "Enregistrement…" : fixedTeamId ? "Ajouter à l’équipe" : "Enregistrer la section"}</button>
  </form>;
}
