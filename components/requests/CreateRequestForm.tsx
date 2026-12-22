"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { createRequestAction, type CreateRequestState } from "@/app/admin/demandes/actions";
import { Notice, ScopeInputs } from "@/components/admin/AdminUi";
import { FormField } from "@/components/admin/FormField";
import { keepValues } from "@/components/admin/submit";
import { secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";
import { adminHref } from "@/lib/admin/nav";

const idle: CreateRequestState = { status: "idle" };

export function CreateRequestForm({ assignment, beneficiary, types }: { assignment: { roleCode: string; scopeId: string | null }; beneficiary: { id: string; name: string }; types: { id: string; name: string; needsDetails: boolean }[] }) {
  const [state, action, pending] = useActionState(createRequestAction, idle);
  const [typeId, setTypeId] = useState("");
  const listHref = adminHref(assignment, "/admin/demandes");
  if (state.status === "success") return <>
    <Notice tone="success">{state.message ?? `Demande envoyée au diocèse pour ${beneficiary.name}.`}</Notice>
    <div className="mt-5 flex flex-col gap-2 sm:flex-row"><Link href={listHref} className={toolButtonClass}>Suivre mes demandes</Link><Link href={adminHref(assignment, "/admin/demandes/nouvelle")} className={secondaryButtonClass}>Faire une autre demande</Link></div>
  </>;
  const needsDetails = types.some((type) => type.id === typeId && type.needsDetails);
  return <form action={action} onSubmit={keepValues(action)}>
    <ScopeInputs assignment={assignment} />
    <input type="hidden" name="beneficiaryId" value={beneficiary.id} />
    <div className="grid max-w-2xl gap-5">
      <FormField name="requestTypeId" label="Type de demande" errors={state.fieldErrors}>{(props) => <select {...props} required value={typeId} onChange={(event) => setTypeId(event.target.value)}><option value="" disabled>Choisir</option>{types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select>}</FormField>
      <FormField name="details" label="Précisions" optional={!needsDetails} errors={state.fieldErrors} hint="Pour une cérémonie, indiquez la date souhaitée, le lieu et les personnes concernées.">{(props) => <textarea {...props} required={needsDetails} maxLength={2000} rows={5} />}</FormField>
    </div>
    {state.status === "error" && <Notice tone="error" className="mt-5">{state.message ?? "Vérifiez les champs signalés."}</Notice>}
    <div className="mt-6 flex flex-col gap-2 sm:flex-row"><button disabled={pending} className={toolButtonClass}>{pending ? "Envoi…" : "Envoyer la demande"}</button><Link href={listHref} className={secondaryButtonClass}>Annuler</Link></div>
  </form>;
}
