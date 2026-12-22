"use client";

import { useActionState } from "react";
import { regenerateTemporarySecret, type TemporarySecretState } from "@/app/admin/access-requests/actions";
import { Notice } from "@/components/admin/AdminUi";
import { CopyButton } from "@/components/registration/CopyButton";
import { checkboxClass, toolButtonClass } from "@/components/portal/form-styles";

const initialState: TemporarySecretState = {};

export function TemporarySecretAction({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(regenerateTemporarySecret, initialState);
  if (state.temporarySecret) return <div role="status" className="rounded-2xl bg-ciel-100 p-4 text-[15px] leading-6">
    <p className="font-semibold text-marine-950">Nouveau mot de passe temporaire, affiché une seule fois :</p>
    <code className="my-3 block select-all rounded-xl bg-white px-3 py-2 font-mono text-[19px] font-semibold text-marine-950">{state.temporarySecret}</code>
    <CopyButton text={state.temporarySecret} label="Copier le mot de passe" />
    <p className="mt-2">Donnez-le directement à la personne. Elle le changera à sa prochaine connexion.</p>
  </div>;
  return <form action={action}>
    <input type="hidden" name="id" value={requestId} />
    <label className="flex min-h-11 items-center gap-3 text-[15px] leading-6"><input type="checkbox" name="identityVerified" required className={checkboxClass} /><span>J’ai vérifié l’identité de la personne.</span></label>
    <button disabled={pending} className={`mt-2 ${toolButtonClass}`}>{pending ? "Création…" : "Donner un nouveau mot de passe"}</button>
    {state.error && <Notice tone="error" className="mt-3">{state.error}</Notice>}
  </form>;
}
