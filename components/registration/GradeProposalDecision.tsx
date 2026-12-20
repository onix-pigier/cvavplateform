"use client";

import { useActionState } from "react";
import { decideGradeProposal, type GradeProposalState } from "@/app/admin/personnes/actions";
import { Notice } from "@/components/admin/AdminUi";
import { keepValues } from "@/components/admin/submit";
import { dangerButtonClass, fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

const initial: GradeProposalState = {};

export function GradeProposalDecision({ proposalId, parishId }: { proposalId: string; parishId: string }) {
  const [state, action, pending] = useActionState(decideGradeProposal, initial);
  return <form action={action} onSubmit={keepValues(action)}>
    <input type="hidden" name="proposalId" value={proposalId} /><input type="hidden" name="parishId" value={parishId} />
    <label className={labelClass} htmlFor={`grade-note-${proposalId}`}>Note <span className="font-normal">(facultatif)</span></label>
    <input id={`grade-note-${proposalId}`} name="note" maxLength={500} autoComplete="off" className={`${fieldClass()} max-w-xl`} />
    {state.error && <Notice tone="error" className="mt-3">{state.error}</Notice>}
    <div className="mt-4 flex flex-wrap gap-2"><button name="decision" value="APPROVE" disabled={pending} className={toolButtonClass}>Valider le grade</button><button name="decision" value="REJECT" disabled={pending} className={dangerButtonClass}>Refuser</button></div>
  </form>;
}
