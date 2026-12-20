"use client";

import { useActionState, useState } from "react";
import { endTeamLeadership, type TeamLeadershipState } from "@/app/admin/personnes/actions";
import { dangerButtonClass, errorTextClass, secondaryButtonClass } from "@/components/portal/form-styles";

const initialState: TeamLeadershipState = {};

export function EndTeamLeadershipButton({ leadershipId, personId, actorScopeId }: { leadershipId: string; personId: string; actorScopeId: string }) {
  const [state, action, pending] = useActionState(endTeamLeadership, initialState);
  const [confirming, setConfirming] = useState(false);
  if (state.ended) return <p role="status" className="mt-2 text-[15px] font-semibold text-feuille-700">Responsabilité terminée.</p>;
  return <form action={action} className="mt-3">
    <input type="hidden" name="leadershipId" value={leadershipId} /><input type="hidden" name="personId" value={personId} /><input type="hidden" name="actorScopeId" value={actorScopeId} />
    {state.error && <p role="alert" className={`mb-2 ${errorTextClass}`}>{state.error}</p>}
    {!confirming ? <button type="button" onClick={() => setConfirming(true)} className={secondaryButtonClass}>Terminer cette responsabilité</button> : <div className="flex flex-wrap items-center gap-2"><p className="w-full text-[15px] font-semibold text-marine-950">Terminer cette responsabilité aujourd’hui ?</p><button type="submit" disabled={pending} className={dangerButtonClass}>{pending ? "Enregistrement…" : "Confirmer la fin"}</button><button type="button" disabled={pending} onClick={() => setConfirming(false)} className={secondaryButtonClass}>Annuler</button></div>}
  </form>;
}
