"use client";

import { useActionState } from "react";
import { regenerateTemporarySecret, type TemporarySecretState } from "@/app/admin/access-requests/actions";

const initialState: TemporarySecretState = {};

export function TemporarySecretAction({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(regenerateTemporarySecret, initialState);
  return (
    <div className="min-w-56">
      {state.temporarySecret ? (
        <div role="status" className="rounded-xl border border-secondary/30 bg-secondary-container/40 p-3">
          <p className="text-xs font-semibold text-primary">Secret temporaire — affiché une seule fois</p>
          <code className="mt-2 block select-all font-mono text-lg font-bold tracking-wider text-primary">{state.temporarySecret}</code>
          <p className="mt-1 text-xs leading-5 text-on-surface-variant">Transmettez-le directement à la personne. Elle devra le remplacer à la prochaine connexion.</p>
        </div>
      ) : (
        <form action={action}>
          <input type="hidden" name="id" value={requestId} />
          <label className="mb-2 flex max-w-xs items-start gap-2 text-xs leading-5 text-on-surface-variant">
            <input type="checkbox" name="identityVerified" required className="mt-1 accent-primary" />
            <span>Je confirme avoir vérifié l’identité du demandeur.</span>
          </label>
          <button disabled={pending} className="min-h-10 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-container disabled:opacity-60">
            {pending ? "Génération…" : "Régénérer le secret temporaire"}
          </button>
          {state.error && <p role="alert" className="mt-2 max-w-xs text-xs leading-5 text-error">{state.error}</p>}
        </form>
      )}
    </div>
  );
}
