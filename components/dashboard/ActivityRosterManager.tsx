"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { StatusBadge, type BadgeTone } from "@/components/dashboard/StatusBadge";
import { ConfirmDialog } from "@/components/dashboard/ConfirmDialog";
import { EmptyState, Notice, Panel, rowClass, rowListClass } from "@/components/admin/AdminUi";
import { formatDateTime } from "@/components/admin/format";
import { dangerButtonClass, fieldClass, labelClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";
import { normalizeSearchText, plural } from "@/lib/portal/directory";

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
  FROZEN: { label: "Liste arrêtée", tone: "positive" },
  CLOSED: { label: "Appel terminé", tone: "neutral" },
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
  if (value === "COMPLETE") return "oui";
  if (value === "PARTIAL") return "non, il manque des participants";
  return historical ? "inconnue, activité ancienne" : "non précisée";
}

export function ActivityRosterManager({
  activity,
  authorizationPending,
  authorizationRefused,
  rosterUnavailable,
  candidates,
  participants,
  freezeOnly = false,
}: {
  /** Accès de secours : inscriptions en lecture seule, seul l'arrêt de la liste reste possible (le jour de l'activité). */
  freezeOnly?: boolean;
  activity: Activity;
  authorizationPending: boolean;
  authorizationRefused: boolean;
  rosterUnavailable: boolean;
  candidates: Candidate[];
  participants: Participant[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [completeness, setCompleteness] = useState<"COMPLETE" | "PARTIAL" | "">(activity.rosterMode === "AUTOMATIC" ? "COMPLETE" : "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [confirmFreeze, setConfirmFreeze] = useState(false);
  const historical = activity.rosterMode === null && activity.rosterStatus === null;
  // La création pose UNKNOWN : la complétude n'a de sens qu'une fois déclarée (liste arrêtée) ou pour l'historique.
  const showCompleteness = historical
    || activity.rosterStatus === "FROZEN"
    || activity.rosterStatus === "CLOSED"
    || activity.rosterCompleteness === "COMPLETE"
    || activity.rosterCompleteness === "PARTIAL";
  const statusBadge = activity.rosterStatus ? rosterStatusBadges[activity.rosterStatus] : { label: "Activité ancienne", tone: "neutral" as const };
  const activeParticipants = participants.filter((participant) => ["EXPECTED", "REGISTERED", "CONFIRMED"].includes(participant.status));
  const registeredIds = new Set(participants
    .filter((participant) => ["EXPECTED", "REGISTERED", "CONFIRMED", "REMOVED"].includes(participant.status))
    .map((participant) => participant.personId));
  const filteredCandidates = useMemo(() => {
    const needle = normalizeSearchText(query);
    return candidates.filter((candidate) => !registeredIds.has(candidate.personId)
      && normalizeSearchText(`${candidate.firstName} ${candidate.lastName} ${candidate.teamName ?? ""} ${candidate.sectionName}`).includes(needle));
  }, [candidates, query, participants]);

  async function mutate(url: string, method: string, body?: unknown) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
      const result = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      if (!response.ok) throw new Error(result?.error?.message ?? "L’opération n’a pas abouti.");
      setMessage({ text: "Modification enregistrée.", failed: false });
      router.refresh();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Le serveur ne répond pas. Réessayez.", failed: true });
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

  const title = <>Liste des participants <span className="ml-1 inline-block align-middle"><StatusBadge tone={statusBadge.tone}>{statusBadge.label}</StatusBadge></span></>;

  if (authorizationPending) return <Panel id="participants" title={title}>{authorizationRefused
    ? <Notice tone="error">L’autorisation de cette activité a été refusée. La personne qui l’organise peut la corriger et envoyer une nouvelle demande.</Notice>
    : <Notice>Cette activité attend son autorisation. La liste et l’appel s’ouvriront dès qu’elle sera accordée.</Notice>}</Panel>;
  if (rosterUnavailable || !activity.rosterStatus || activity.rosterStatus === "NOT_OPEN") return <Panel id="participants" title={title}><Notice>Les inscriptions ne sont pas ouvertes pour cette activité.</Notice></Panel>;

  const details = showCompleteness && <>Liste complète : <strong>{completenessLabel(activity.rosterCompleteness, historical)}</strong>.</>;
  const participantName = (participant: Participant) => `${participant.person.firstName} ${participant.person.lastName}`;

  if (activity.rosterStatus !== "OPEN") return <Panel flush id="participants" title={title} intro={<>{plural(activeParticipants.length, "participant")}{activity.rosterFrozenAt ? `, liste arrêtée le ${formatDateTime(new Date(activity.rosterFrozenAt))}` : ""}. {details}</>}>
    <ul className={rowListClass}>{participants.map((participant) => <li key={participant.id} className={`${rowClass} flex flex-wrap items-center justify-between gap-2`}><strong className="text-[17px] text-marine-950">{participantName(participant)}</strong><ParticipantBadge status={participant.status} /></li>)}</ul>
  </Panel>;

  return <>
    {activity.rosterMode === "AUTOMATIC" ? <Panel flush id="participants" title={title} intro={<>{plural(candidates.length, "membre")} attendu{candidates.length > 1 ? "s" : ""} : tous ceux du lieu au début de l’activité. {details}</>}>
      {candidates.length ? <ul className={`${rowListClass} max-h-[32rem] overflow-y-auto`} tabIndex={0} aria-label="Membres attendus">{candidates.map((candidate) => <li key={candidate.personId} className={rowClass}><strong className="text-[17px] text-marine-950">{candidate.firstName} {candidate.lastName}</strong><span className="block text-[15px]">{[candidate.parishName, candidate.sectionName, candidate.teamName].filter(Boolean).join(" · ")}</span></li>)}</ul> : <EmptyState title="Aucun membre dans ce lieu">Ajoutez d’abord des membres à la paroisse ou à l’équipe, puis revenez faire l’appel.</EmptyState>}
    </Panel> : <>
      <Panel flush id="participants" title={title} intro={<>{activeParticipants.length > 1 ? `${activeParticipants.length} inscrits` : `${activeParticipants.length} inscrit`}. {freezeOnly ? "Avec l’accès de secours, la liste s’arrête telle quelle ; les inscriptions se modifient avec votre connexion habituelle." : "Vous pouvez la modifier tant qu’elle n’est pas arrêtée."} {details}</>}>
        {participants.length ? <ul className={rowListClass}>{participants.map((participant) => <li key={participant.id} className={`${rowClass} flex flex-wrap items-center justify-between gap-3`}><span className="flex flex-wrap items-center gap-x-3 gap-y-1"><strong className="text-[17px] text-marine-950">{participantName(participant)}</strong><ParticipantBadge status={participant.status} /></span><span className="flex flex-wrap gap-2">{!freezeOnly && participant.status === "REGISTERED" && <button type="button" disabled={busy} onClick={() => void mutate(`/api/activities/${activity.id}/participants/${participant.id}`, "PATCH", { action: "CONFIRM" })} className={secondaryButtonClass}>Confirmer<span className="sr-only"> {participantName(participant)}</span></button>}{!freezeOnly && ["REGISTERED", "CONFIRMED"].includes(participant.status) && <button type="button" disabled={busy} onClick={() => void mutate(`/api/activities/${activity.id}/participants/${participant.id}`, "PATCH", { action: "WITHDRAW" })} className={dangerButtonClass}>Retirer<span className="sr-only"> {participantName(participant)}</span></button>}</span></li>)}</ul> : <EmptyState title="Personne n’est encore inscrit">{freezeOnly ? null : "Inscrivez les participants depuis la liste ci-dessous."}</EmptyState>}
      </Panel>
      {!freezeOnly && <Panel flush id="inscrire" title="Inscrire des participants" shape="b">
        <div className="px-5 pb-5 sm:px-7"><label htmlFor="chercher-participant" className={labelClass}>Chercher un membre</label><input id="chercher-participant" value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder="Prénom, nom ou équipe" className={`${fieldClass()} max-w-lg`} /></div>
        {filteredCandidates.length ? <ul className={`${rowListClass} !border-t`}>{filteredCandidates.slice(0, 100).map((candidate) => <li key={candidate.personId} className={`${rowClass} flex flex-wrap items-center justify-between gap-3`}><span><strong className="text-[17px] text-marine-950">{candidate.firstName} {candidate.lastName}</strong><span className="block text-[15px]">{[candidate.sectionName, candidate.teamName].filter(Boolean).join(" · ")}</span></span><button type="button" disabled={busy} onClick={() => void mutate(`/api/activities/${activity.id}/participants`, "POST", { personId: candidate.personId })} className={secondaryButtonClass}>Inscrire<span className="sr-only"> {candidate.firstName} {candidate.lastName}</span></button></li>)}</ul> : <EmptyState title={query ? "Aucun membre ne correspond" : "Tous les membres sont déjà inscrits"} />}
        {filteredCandidates.length > 100 && <p className="border-t border-marine-900/10 px-5 py-4 text-[15px] sm:px-7">100 premiers membres affichés. Cherchez un nom pour voir les autres.</p>}
      </Panel>}
    </>}

    <Panel id="arreter" title="Passer à l’appel" shape="d" intro="Arrêtez la liste : la feuille d’appel s’ouvre avec ces participants.">
      <div className="max-w-lg">
        <label htmlFor="liste-complete" className={labelClass}>La liste est-elle complète ?</label>
        <select id="liste-complete" required={activity.rosterMode === "EXPLICIT"} value={completeness} onChange={(event) => setCompleteness(event.target.value as "" | "COMPLETE" | "PARTIAL")} className={fieldClass()}><option value="">Choisir</option><option value="COMPLETE">Oui, la liste est complète</option><option value="PARTIAL">Non, il manque des participants</option></select>
        {completeness === "PARTIAL" && <div className="mt-4"><label htmlFor="liste-motif" className={labelClass}>Pourquoi manque-t-il des participants ?</label><textarea id="liste-motif" value={reason} onChange={(event) => setReason(event.target.value)} minLength={5} maxLength={500} required className={`${fieldClass()} min-h-24`} /></div>}
      </div>
      <div role="status" aria-live="polite">{message && <p className={`mt-4 rounded-2xl px-4 py-3 text-[15px] font-medium leading-6 ${message.failed ? "border-2 border-laterite-700/40 text-laterite-800" : "bg-ciel-100 text-marine-950"}`}>{message.text}</p>}</div>
      <button type="button" disabled={busy || !canFreeze} onClick={() => setConfirmFreeze(true)} className={`mt-5 ${toolButtonClass}`}>{busy ? "Enregistrement…" : "Arrêter la liste"}</button>
      <ConfirmDialog open={confirmFreeze} title="Arrêter la liste ?" confirmLabel="Arrêter et faire l’appel" onConfirm={freeze} onCancel={() => setConfirmFreeze(false)}>
        <p>La liste comptera {plural(freezeCount, "participant")} et sera notée {completeness === "PARTIAL" ? "incomplète" : "complète"}.</p>
        <p>Vous ne pourrez plus ajouter ni retirer de participant ensuite.</p>
      </ConfirmDialog>
    </Panel>
  </>;
}
