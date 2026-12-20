"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { useState, type FormEvent } from "react";
import { Notice, Panel } from "@/components/admin/AdminUi";
import { fieldClass, labelClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";

type ActivityType = { id: string; name: string; requiresValidation: boolean; requiresAuthorization: boolean; defaultRosterMode: "AUTOMATIC" | "EXPLICIT" | null };

export function ActivityCreateForm({ types, scopeType, scopeId, returnTo }: {
  types: ActivityType[];
  scopeType: string;
  scopeId: string;
  returnTo: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [activityTypeId, setActivityTypeId] = useState("");
  const [rosterMode, setRosterMode] = useState<"" | "AUTOMATIC" | "EXPLICIT">("");
  const selectedType = types.find((type) => type.id === activityTypeId);
  const needsRosterChoice = Boolean(selectedType && selectedType.defaultRosterMode === null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const values = new FormData(event.currentTarget);
    const startDate = new Date(String(values.get("startDate")));
    const endDate = new Date(String(values.get("endDate")));
    if (!Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime())) {
      setError("Renseignez une date de début et une date de fin valides.");
      setPending(false);
      return;
    }
    try {
      const response = await fetch("/api/activities", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: values.get("name"),
          activityTypeId: values.get("activityTypeId"),
          ...(needsRosterChoice ? { rosterMode: values.get("rosterMode") } : {}),
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          location: values.get("location") || null,
          scopeType,
          scopeId,
        }),
      });
      const result = await response.json().catch(() => null) as { data?: { id?: string }; error?: { message?: string } } | null;
      if (!response.ok || !result?.data?.id) throw new Error(result?.error?.message ?? "L’activité n’a pas pu être enregistrée. Réessayez.");
      router.push(`/admin/activites/${result.data.id}?${returnTo}` as Route);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le serveur ne répond pas. Vérifiez votre connexion et réessayez.");
      setPending(false);
    }
  }

  return <form onSubmit={submit}>
    <Panel>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="min-w-0 sm:col-span-2"><label htmlFor="activite-nom" className={labelClass}>Nom de l’activité</label><input id="activite-nom" required name="name" minLength={2} maxLength={160} autoComplete="off" placeholder="Ex. Rencontre de section" className={fieldClass()} /></div>
        <div className="min-w-0"><label htmlFor="activite-type" className={labelClass}>Type</label><select id="activite-type" required name="activityTypeId" value={activityTypeId} onChange={(event) => { setActivityTypeId(event.target.value); setRosterMode(""); }} className={fieldClass()}><option value="" disabled>Choisir un type</option>{types.map((type) => <option key={type.id} value={type.id}>{type.name}{type.requiresAuthorization ? " (autorisation nécessaire)" : ""}</option>)}</select></div>
        <div className="min-w-0"><label htmlFor="activite-lieu" className={labelClass}>Lieu <span className="font-normal">(facultatif)</span></label><input id="activite-lieu" name="location" maxLength={240} className={fieldClass()} /></div>
        {selectedType?.requiresAuthorization && <Notice className="sm:col-span-2">Ce type d’activité demande une autorisation. La demande part dès la création ; l’appel s’ouvrira une fois l’autorisation accordée.</Notice>}
        {selectedType?.defaultRosterMode ? <p className="text-[15px] leading-6 sm:col-span-2">{selectedType.defaultRosterMode === "EXPLICIT" ? "Les participants seront inscrits un par un avant l’appel." : "Tous les membres du lieu seront attendus à l’appel."}</p> : needsRosterChoice ? <div className="min-w-0 sm:col-span-2"><label htmlFor="activite-participants" className={labelClass}>Participants attendus</label><select id="activite-participants" required name="rosterMode" value={rosterMode} onChange={(event) => setRosterMode(event.target.value as "" | "AUTOMATIC" | "EXPLICIT")} className={fieldClass()}><option value="">Choisir</option><option value="AUTOMATIC">Tous les membres du lieu</option><option value="EXPLICIT">Les personnes que j’inscris une par une</option></select></div> : null}
        <div className="min-w-0"><label htmlFor="activite-debut" className={labelClass}>Début</label><input id="activite-debut" required type="datetime-local" name="startDate" className={fieldClass()} /></div>
        <div className="min-w-0"><label htmlFor="activite-fin" className={labelClass}>Fin</label><input id="activite-fin" required type="datetime-local" name="endDate" className={fieldClass()} /></div>
      </div>
      {error && <Notice tone="error" className="mt-5">{error}</Notice>}
      {!types.length && <Notice className="mt-5">Aucun type d’activité n’est enregistré. Contactez l’administration diocésaine.</Notice>}
      <div className="mt-6 flex flex-col gap-2 sm:flex-row"><button disabled={pending || !types.length} className={toolButtonClass}>{pending ? "Enregistrement…" : "Créer l’activité"}</button><Link href={`/admin/activites?${returnTo}` as Route} className={secondaryButtonClass}>Annuler</Link></div>
    </Panel>
  </form>;
}
