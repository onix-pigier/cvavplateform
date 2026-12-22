"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { resubmitActivityAuthorizationAction } from "@/app/admin/activites/actions";
import { Notice, Panel } from "@/components/admin/AdminUi";
import { formatDateTime, requestStatusBadges } from "@/components/admin/format";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

type PreviousRequest = { id: string; status: keyof typeof requestStatusBadges; decisionNote: string | null; createdAt: Date; requestType: { name: string } };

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

  return <Panel id="autorisation" title="Demandes d’autorisation" shape="c">
    {requests.length ? <ol className="divide-y divide-marine-900/10">{requests.map((request) => {
      const badge = request.status === "REJECTED" ? { label: "Autorisation refusée", tone: "danger" as const } : requestStatusBadges[request.status];
      return <li key={request.id} className="py-3 first:pt-0">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[15px]"><span className="font-bold text-marine-950">{request.requestType.name}</span>, envoyée le {formatDateTime(new Date(request.createdAt))}</p><StatusBadge tone={badge.tone}>{badge.label}</StatusBadge></div>
        {request.status === "REJECTED" && request.decisionNote && <p className="mt-1 text-[15px] leading-6"><span className="font-semibold text-marine-950">Motif du refus : </span>{request.decisionNote}</p>}
      </li>;
    })}</ol> : <p className="text-[15px]">Aucune demande n’a encore été envoyée.</p>}

    {latest?.status === "REJECTED" && <form onSubmit={submit} className="mt-4 border-t border-marine-900/10 pt-5">
      <h3 className="text-[17px] font-bold text-marine-950">Corriger et demander à nouveau</h3>
      <p className="mt-1 text-[15px] leading-6">Le refus précédent reste dans l’historique.</p>
      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        <div className="min-w-0 sm:col-span-2"><label htmlFor="revision-nom" className={labelClass}>Nom de l’activité</label><input id="revision-nom" name="name" required minLength={2} maxLength={160} defaultValue={activity.name} className={fieldClass()} /></div>
        <div className="min-w-0"><label htmlFor="revision-debut" className={labelClass}>Début</label><input id="revision-debut" name="startDate" required type="datetime-local" defaultValue={localDateTime(activity.startDate)} className={fieldClass()} /></div>
        <div className="min-w-0"><label htmlFor="revision-fin" className={labelClass}>Fin</label><input id="revision-fin" name="endDate" required type="datetime-local" defaultValue={localDateTime(activity.endDate)} className={fieldClass()} /></div>
        <div className="min-w-0 sm:col-span-2"><label htmlFor="revision-lieu" className={labelClass}>Lieu</label><input id="revision-lieu" name="location" maxLength={240} defaultValue={activity.location ?? ""} className={fieldClass()} /></div>
      </div>
      {message && !message.startsWith("La nouvelle demande") && <Notice tone="error" className="mt-4">{message}</Notice>}
      <button disabled={pending} className={`mt-5 ${toolButtonClass}`}>{pending ? "Envoi…" : "Envoyer la nouvelle demande"}</button>
    </form>}
    {message.startsWith("La nouvelle demande") && <Notice tone="success" className="mt-4">{message}</Notice>}
  </Panel>;
}
