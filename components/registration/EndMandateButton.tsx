"use client";

import { useActionState, useState } from "react";
import { endPersonMandate, type MandateState } from "@/app/admin/personnes/actions";
import { dangerButtonClass, errorTextClass, secondaryButtonClass } from "@/components/portal/form-styles";

type Props = { mandateId: string; personId: string; role: "SUPER_ADMIN" | "ADMIN_DOYENNE" | "ADMIN_PAROISSE"; actorScopeId: string | null };
const initialState: MandateState = {};

export function EndMandateButton({ mandateId, personId, role, actorScopeId }: Props) {
  const [state, action, pending] = useActionState(endPersonMandate, initialState);
  const [confirming, setConfirming] = useState(false);
  if (state.ended) return <p role="status" className="mt-2 text-[15px] font-semibold text-feuille-700">Fonction terminée.</p>;

  return <form action={action} className="mt-3">
    <input type="hidden" name="mandateId" value={mandateId} /><input type="hidden" name="personId" value={personId} /><input type="hidden" name="role" value={role} /><input type="hidden" name="actorScopeId" value={actorScopeId ?? ""} />
    {state.error && <p role="alert" className={`mb-2 ${errorTextClass}`}>{state.error}</p>}
    {!confirming ? <button type="button" onClick={() => setConfirming(true)} className={secondaryButtonClass}>Terminer cette fonction</button> : <div className="flex flex-wrap items-center gap-2"><p className="w-full text-[15px] font-semibold text-marine-950">Terminer cette fonction aujourd’hui ?</p><button type="submit" disabled={pending} className={dangerButtonClass}>{pending ? "Enregistrement…" : "Confirmer la fin"}</button><button type="button" disabled={pending} onClick={() => setConfirming(false)} className={secondaryButtonClass}>Annuler</button></div>}
  </form>;
}
