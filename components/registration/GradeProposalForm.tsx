"use client";

import { useActionState } from "react";
import { proposePersonGrade, type GradeProposalState } from "@/app/admin/personnes/actions";
import { Notice } from "@/components/admin/AdminUi";
import { keepValues } from "@/components/admin/submit";
import { fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

const initial: GradeProposalState = {};

export function GradeProposalForm({ personId, scopeId, grades }: { personId: string; scopeId: string; grades: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(proposePersonGrade, initial);
  if (state.submitted) return <Notice tone="success">Proposition envoyée à la paroisse, qui décidera.</Notice>;
  return <form action={action} onSubmit={keepValues(action)}>
    <input type="hidden" name="personId" value={personId} />
    <input type="hidden" name="scopeId" value={scopeId} />
    <label className={labelClass} htmlFor="proposed-grade">Prochain grade</label>
    <select id="proposed-grade" name="gradeId" required defaultValue="" className={`${fieldClass()} max-w-sm`}><option value="" disabled>Choisir un grade</option>{grades.map((grade) => <option key={grade.id} value={grade.id}>{grade.name}</option>)}</select>
    {state.error && <Notice tone="error" className="mt-4">{state.error}</Notice>}
    <button disabled={pending} className={`mt-5 ${toolButtonClass}`}>{pending ? "Envoi…" : "Envoyer la proposition"}</button>
  </form>;
}
