"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { resubmitActivityAuthorizationAction } from "@/app/admin/activites/actions";

type PreviousRequest = { id: string; status: string; decisionNote: string | null; createdAt: Date; requestType: { name: string } };

function localDateTime(value: Date) {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function ActivityAuthorizationResubmission({ activity, requests }: {
  activity: { id: string; name: string; startDate: Date; endDate: Date; location: string | null };
  requests: PreviousRequest[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const latest = requests[0];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!latest || latest.status !== "REJECTED" || pending) return;
    const values = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await resubmitActivityAuthorizationAction({
        activityId: activity.id,
        name: String(values.get("name") ?? ""),
        startDate: String(values.get("startDate") ?? ""),
        endDate: String(values.get("endDate") ?? ""),
        location: String(values.get("location") ?? "") || null,
      });
      setMessage(result.message);
      if (result.success) router.refresh();
    });
  }

  return <section className="mt-6 rounded-2xl border border-outline-variant bg-surface-container-lowest p-5">
    <h2 className="font-title-lg text-title-lg text-primary">Historique des demandes d’autorisation</h2>
    {requests.length ? <ol className="mt-4 grid gap-3">{requests.map((request) => <li key={request.id} className="rounded-xl bg-surface-container-low p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-primary">{request.requestType.name}</span><span className="rounded-full border border-outline-variant px-3 py-1">{request.status === "REJECTED" ? "Refusée" : request.status === "APPROVED" ? "Approuvée" : request.status === "PENDING" ? "En attente · paroisse" : request.status === "SECTION_APPROVED" ? "En attente · doyenné" : request.status === "DOYENNE_APPROVED" ? "En attente · diocèse" : request.status}</span></div>
      <p className="mt-1 text-xs text-on-surface-variant">Soumise le {new Date(request.createdAt).toLocaleString("fr-FR")}</p>
      {request.status === "REJECTED" && request.decisionNote && <p className="mt-3 rounded-lg border-l-2 border-error bg-error-container/30 p-3 text-on-error-container"><span className="font-semibold">Motif du refus : </span>{request.decisionNote}</p>}
    </li>)}</ol> : <p className="mt-3 text-sm text-on-surface-variant">Aucune demande n’est encore enregistrée.</p>}

    {latest?.status === "REJECTED" && <>
      <div className="mt-5 rounded-xl border border-error/30 bg-error-container/30 p-4 text-sm text-on-error-container"><p className="font-semibold">Autorisation refusée</p><p className="mt-1">Modifiez les éléments concernés puis soumettez une nouvelle demande. Le refus précédent restera dans l’historique.</p></div>
      <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="sm:col-span-2 grid gap-1.5 text-sm font-medium text-primary">Nom de l’activité<input name="name" required minLength={2} maxLength={160} defaultValue={activity.name} className="min-h-11 rounded-xl border border-outline-variant bg-surface px-3 font-normal text-on-surface" /></label>
        <label className="grid gap-1.5 text-sm font-medium text-primary">Début<input name="startDate" required type="datetime-local" defaultValue={localDateTime(activity.startDate)} className="min-h-11 rounded-xl border border-outline-variant bg-surface px-3 font-normal text-on-surface" /></label>
        <label className="grid gap-1.5 text-sm font-medium text-primary">Fin<input name="endDate" required type="datetime-local" defaultValue={localDateTime(activity.endDate)} className="min-h-11 rounded-xl border border-outline-variant bg-surface px-3 font-normal text-on-surface" /></label>
        <label className="sm:col-span-2 grid gap-1.5 text-sm font-medium text-primary">Lieu<input name="location" maxLength={240} defaultValue={activity.location ?? ""} className="min-h-11 rounded-xl border border-outline-variant bg-surface px-3 font-normal text-on-surface" /></label>
        {message && <p role={message.startsWith("La nouvelle demande") ? "status" : "alert"} className="sm:col-span-2 text-sm">{message}</p>}
        <button disabled={pending} className="sm:col-span-2 min-h-11 rounded-full bg-primary px-5 font-semibold text-on-primary disabled:opacity-60">{pending ? "Envoi…" : "Modifier et soumettre une nouvelle demande"}</button>
      </form>
    </>}
  </section>;
}
