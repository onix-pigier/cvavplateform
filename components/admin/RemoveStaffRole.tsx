"use client";

import { startTransition, useActionState, useState } from "react";
import { removeStaffRoleAction, type StaffAccountState } from "@/app/admin/acces/actions";
import { ScopeInputs } from "@/components/admin/AdminUi";
import { ConfirmDialog } from "@/components/dashboard/ConfirmDialog";
import { dangerButtonClass, errorTextClass } from "@/components/portal/form-styles";

const idle: StaffAccountState = { status: "idle" };

export function RemoveStaffRole({ assignment, userRoleId, name, role }: { assignment: { roleCode: string; scopeId: string | null }; userRoleId: string; name: string; role: string }) {
  const [state, action, pending] = useActionState(removeStaffRoleAction, idle);
  const [form, setForm] = useState<FormData | null>(null);
  return <>
    <form onSubmit={(event) => { event.preventDefault(); setForm(new FormData(event.currentTarget)); }}>
      <ScopeInputs assignment={assignment} /><input type="hidden" name="userRoleId" value={userRoleId} />
      <button disabled={pending} className={dangerButtonClass}>{pending ? "Retrait…" : "Retirer ce rôle"}<span className="sr-only"> : {name}, {role}</span></button>
      {state.status === "error" && <p role="alert" className={errorTextClass}>{state.message}</p>}
    </form>
    <ConfirmDialog open={Boolean(form)} tone="danger" title="Retirer ce rôle ?" confirmLabel="Retirer le rôle" onCancel={() => setForm(null)} onConfirm={() => { const data = form; setForm(null); if (data) startTransition(() => action(data)); }}>
      <p>{name} ne sera plus {role.toLocaleLowerCase("fr")}. Ses appareils seront déconnectés.</p><p>Sa fiche de membre et son compte restent.</p>
    </ConfirmDialog>
  </>;
}
