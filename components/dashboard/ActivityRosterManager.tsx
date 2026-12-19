"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { StatusBadge, type BadgeTone } from "@/components/dashboard/StatusBadge";
import { ConfirmDialog } from "@/components/dashboard/ConfirmDialog";

type Completeness = "COMPLETE" | "PARTIAL" | "UNKNOWN" | null;
type Candidate = { personId: string; firstName: string; lastName: string; parishName: string; sectionName: string; teamName: string | null };
type ParticipantStatus = "EXPECTED" | "REGISTERED" | "CONFIRMED" | "WITHDRAWN" | "REMOVED";
type RosterStatus = "NOT_OPEN" | "OPEN" | "FROZEN" | "CLOSED";
type Participant = { id: string; personId: string; status: ParticipantStatus; registeredAt: Date | null; confirmedAt: Date | null; withdrawnAt: Date | null; person: { firstName: string; lastName: string } };
type Activity = {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  location: string | null;
  authorizationRequired: boolean;
  authorizingRequest: { id: string; status: string } | null;
  responsible: { id: string; firstName: string; lastName: string } | null;
  authorizationRequests: Array<{ id: string; status: string; decisionNote: string | null; createdAt: Date; requestType: { name: string } }>;
  activityType: { name: string; requiresAuthorization: boolean };
  rosterMode: "AUTOMATIC" | "EXPLICIT" | null;
  rosterStatus: RosterStatus | null;
  rosterCompleteness: Completeness;
  rosterFrozenAt: Date | null;
};

const rosterStatusBadges: Record<RosterStatus, { label: string; tone: BadgeTone }> = {
  NOT_OPEN: { label: "Inscriptions non ouvertes", tone: "neutral" },
  OPEN: { label: "Ouvert aux inscriptions", tone: "info" },
  FROZEN: { label: "Roster gelé", tone: "positive" },
  CLOSED: { label: "Clôturé", tone: "neutral" },
};

const participantBadges: Record<ParticipantStatus, { label: string; tone: BadgeTone }> = {
  EXPECTED: { label: "Attendu", tone: "neutral" },
  REGISTERED: { label: "Inscrit", tone: "info" },
  CONFIRMED: { label: "Confirmé", tone: "positive" },
  WITHDRAWN: { label: "Retiré", tone: "warning" },
  REMOVED: { label: "Écarté", tone: "danger" },
};

function ParticipantBadge({ status }: { status: ParticipantStatus }) {
  const badge = participantBadges[status];
  return <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>;
}

function completenessLabel(value: Completeness, historical: boolean) {
  if (value === "COMPLETE") return "Complète";
  if (value === "PARTIAL") return "Partielle";
  return historical ? "Inconnue (données historiques)" : "Non déclarée";
}

export function ActivityRosterManager({
  activity,
  authorizationPending,
  rosterUnavailable,
  candidates,
  participants,
  freezeOnly = false,
}: {
  /** Accès de secours : inscriptions en lecture seule, seul le gel reste possible (le jour de l'activité). */
  freezeOnly?: boolean;
  activity: Activity;
  authorizationPending: boolean;
  rosterUnavailable: boolean;
  candidates: Candidate[];
  participants: Participant[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [completeness, setCompleteness] = useState<"COMPLETE" | "PARTIAL" | "">(activity.rosterMode === "AUTOMATIC" ? "COMPLETE" : "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmFreeze, setConfirmFreeze] = useState(false);
  const historical = activity.rosterMode === null && activity.rosterStatus === null;
  // La création pose UNKNOWN : la complétude n'a de sens qu'une fois déclarée (gel) ou pour l'historique.
  const showCompleteness = historical
    || activity.rosterStatus === "FROZEN"
    || activity.rosterStatus === "CLOSED"
    || activity.rosterCompleteness === "COMPLETE"
    || activity.rosterCompleteness === "PARTIAL";
  const statusBadge = activity.rosterStatus ? rosterStatusBadges[activity.rosterStatus] : { label: "Données historiques", tone: "neutral" as const };
  const activeParticipants = participants.filter((participant) => ["EXPECTED", "REGISTERED", "CONFIRMED"].includes(participant.status));
  const registeredIds = new Set(participants
    .filter((participant) => ["EXPECTED", "REGISTERED", "CONFIRMED", "REMOVED"].includes(participant.status))
    .map((participant) => participant.personId));
  const filteredCandidates = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("fr");
    return candidates.filter((candidate) => !registeredIds.has(candidate.personId)
      && `${candidate.firstName} ${candidate.lastName} ${candidate.teamName ?? ""} ${candidate.sectionName}`.toLocaleLowerCase("fr").includes(needle));
  }, [candidates, query, participants]);

  async function mutate(url: string, method: string, body?: unknown) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
      const result = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      if (!response.ok) throw new Error(result?.error?.message ?? "L’opération n’a pas abouti.");
      setMessage("Modification enregistrée.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Le serveur ne répond pas.");
    } finally {
      setBusy(false);
    }
  }

  const canFreeze = completeness !== "" && (completeness !== "PARTIAL" || reason.trim().length >= 5);
  const freezeCount = activity.rosterMode === "AUTOMATIC" ? candidates.length : activeParticipants.length;

  function freeze() {
    setConfirmFreeze(false);
    void mutate(`/api/activities/${activity.id}/roster/freeze`, "POST", { completeness: completeness || undefined, reason: completeness === "PARTIAL" ? reason : undefined });
  }

  return <section className="mt-6 overflow-hidden rounded-3xl border border-outline-variant bg-surface-container-lowest">
    <header className="border-b border-outline-variant p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-title-lg text-title-lg text-primary">Préparation du roster</h2><p className="mt-1 text-sm text-on-surface-variant">Cette interface prépare la liste des participants. Le pointage sera traité dans une étape séparée.</p></div>
        <StatusBadge tone={statusBadge.tone}>{statusBadge.label}</StatusBadge>
      </div>
      {showCompleteness && <p className="mt-3 text-sm">Complétude : <strong>{completenessLabel(activity.rosterCompleteness, historical)}</strong></p>}
    </header>

    {authorizationPending ? <div role="status" className="p-5 text-sm text-on-surface-variant">L’autorisation officielle est en attente. Le roster reste inaccessible jusqu’à son approbation.</div>
      : rosterUnavailable ? <div role="status" className="p-5 text-sm text-on-surface-variant">Le roster n’est pas ouvert. Vérifiez l’autorisation et l’état de l’activité.</div>
      : activity.rosterStatus === "OPEN" ? <>
        <div className="p-5 sm:p-6">
          {activity.rosterMode === "AUTOMATIC" ? <>
            <h3 className="font-semibold text-primary">Prévisualisation automatique</h3>
            <p className="mt-1 text-sm text-on-surface-variant">{candidates.length} personne(s) admissible(s), calculées selon les appartenances valides au début de l’activité. Cette prévisualisation n’écrit aucun participant.</p>
            <ul className="mt-4 divide-y divide-outline-variant rounded-xl border border-outline-variant">{candidates.map((candidate) => <li key={candidate.personId} className="p-3 text-sm"><strong>{candidate.firstName} {candidate.lastName}</strong><span className="block text-on-surface-variant">{candidate.parishName} · {candidate.sectionName}{candidate.teamName ? ` · ${candidate.teamName}` : ""}</span></li>)}</ul>
          </> : <>
            <h3 className="font-semibold text-primary">Inscriptions nominatives</h3>
            {freezeOnly ? <p className="mt-1 text-sm text-on-surface-variant">{activeParticipants.length} participant(s) inscrit(s) ou confirmé(s). En accès de secours, la liste se gèle telle quelle ; les inscriptions se modifient avec votre connexion habituelle.</p> : <>
            <p className="mt-1 text-sm text-on-surface-variant">{activeParticipants.length} participant(s) inscrit(s) ou confirmé(s). Les inscriptions restent modifiables jusqu’au gel.</p>
            <label className="mt-4 block"><span className="sr-only">Rechercher une personne admissible</span><input value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder="Rechercher parmi les membres admissibles…" className="min-h-11 w-full rounded-full border border-outline-variant bg-surface px-4 text-sm sm:max-w-lg" /></label>
            <ul className="mt-3 divide-y divide-outline-variant rounded-xl border border-outline-variant">{filteredCandidates.slice(0, 100).map((candidate) => <li key={candidate.personId} className="flex flex-wrap items-center justify-between gap-3 p-3"><span className="text-sm"><strong>{candidate.firstName} {candidate.lastName}</strong><span className="block text-on-surface-variant">{candidate.sectionName}{candidate.teamName ? ` · ${candidate.teamName}` : ""}</span></span><button type="button" disabled={busy} onClick={() => void mutate(`/api/activities/${activity.id}/participants`, "POST", { personId: candidate.personId })} className="min-h-10 rounded-full border border-outline-variant px-4 text-sm font-semibold text-primary disabled:opacity-50">Inscrire</button></li>)}</ul>
            {filteredCandidates.length > 100 && <p className="mt-2 text-xs text-on-surface-variant">Affichage limité aux 100 premiers résultats; utilisez la recherche.</p>}
          </>}
          </>}
        </div>

        {activity.rosterMode === "EXPLICIT" && <div className="border-t border-outline-variant p-5 sm:p-6">
          <h3 className="font-semibold text-primary">Liste inscrite</h3>
          {!participants.length ? <p className="mt-2 text-sm text-on-surface-variant">Aucune inscription.</p> : <ul className="mt-3 divide-y divide-outline-variant">{participants.map((participant) => <li key={participant.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"><strong>{participant.person.firstName} {participant.person.lastName}</strong><ParticipantBadge status={participant.status} /></span><span className="flex gap-2">{!freezeOnly && participant.status === "REGISTERED" && <button type="button" disabled={busy} onClick={() => void mutate(`/api/activities/${activity.id}/participants/${participant.id}`, "PATCH", { action: "CONFIRM" })} className="min-h-10 rounded-full border border-outline-variant px-3 text-xs font-semibold">Confirmer</button>}{!freezeOnly && ["REGISTERED", "CONFIRMED"].includes(participant.status) && <button type="button" disabled={busy} onClick={() => void mutate(`/api/activities/${activity.id}/participants/${participant.id}`, "PATCH", { action: "WITHDRAW" })} className="min-h-10 rounded-full border border-error/40 px-3 text-xs font-semibold text-error">Retirer</button>}</span></li>)}</ul>}
        </div>}

        <div className="border-t border-outline-variant bg-surface-container-low p-5 sm:p-6">
          <h3 className="font-semibold text-primary">Déclaration de complétude et gel</h3>
          <p className="mt-1 text-sm text-on-surface-variant">Le gel fige la sélection et les rattachements territoriaux; il ne lance pas le pointage.</p>
          <label className="mt-4 block"><span className="mb-1 block text-sm font-medium">{activity.rosterMode === "EXPLICIT" ? "Déclaration obligatoire" : "Complétude déclarée (complète par défaut)"}</span><select required={activity.rosterMode === "EXPLICIT"} value={completeness} onChange={(event) => setCompleteness(event.target.value as "" | "COMPLETE" | "PARTIAL")} className="min-h-11 w-full rounded-xl border border-outline-variant bg-surface px-3 sm:max-w-sm"><option value="">Choisir…</option><option value="COMPLETE">La liste est complète</option><option value="PARTIAL">La liste est incomplète</option></select></label>
          {completeness === "PARTIAL" && <label className="mt-3 block"><span className="mb-1 block text-sm font-medium">Motif obligatoire</span><textarea value={reason} onChange={(event) => setReason(event.target.value)} minLength={5} maxLength={500} required className="min-h-24 w-full rounded-xl border border-outline-variant bg-surface p-3" /></label>}
          {message && <p role="status" className="mt-3 text-sm text-on-surface-variant">{message}</p>}
          <button type="button" disabled={busy || !canFreeze} onClick={() => setConfirmFreeze(true)} className="mt-4 min-h-11 rounded-full bg-primary px-5 font-semibold text-on-primary disabled:opacity-50">{busy ? "Enregistrement…" : "Geler le roster"}</button>
          <ConfirmDialog open={confirmFreeze} title="Geler le roster ?" confirmLabel="Confirmer le gel" onConfirm={freeze} onCancel={() => setConfirmFreeze(false)}>
            <p>La liste sera figée avec {freezeCount} participant{freezeCount > 1 ? "s" : ""}, déclarée {completeness === "PARTIAL" ? "incomplète" : "complète"}. Les inscriptions ne pourront plus être modifiées.</p>
            <p>Cette action est irréversible. La feuille d’émargement s’ouvrira ensuite pour le pointage.</p>
          </ConfirmDialog>
        </div>
      </> : activity.rosterStatus === "FROZEN" || activity.rosterStatus === "CLOSED" ? <div className="p-5 sm:p-6">
        <h3 className="font-semibold text-primary">Roster gelé · {activeParticipants.length} participant(s)</h3>
        {activity.rosterFrozenAt && <p className="mt-1 text-sm text-on-surface-variant">Gelé le {new Date(activity.rosterFrozenAt).toLocaleString("fr-FR")}</p>}
        <ul className="mt-4 divide-y divide-outline-variant rounded-xl border border-outline-variant">{participants.map((participant) => <li key={participant.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 p-3 text-sm"><strong>{participant.person.firstName} {participant.person.lastName}</strong><ParticipantBadge status={participant.status} /></li>)}</ul>
      </div> : <div className="p-5 text-sm text-on-surface-variant">État du roster non reconnu; aucune opération n’est disponible.</div>}
  </section>;
}
