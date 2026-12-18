"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
export type AttendanceMember = {
  participantId: string | null;
  personId: string;
  firstName: string;
  lastName: string;
  grade: string | null;
  section: string;
  team: string | null;
  parish: string | null;
  status: AttendanceStatus | null;
  justification: string | null;
  recordedAt: Date | null;
  recordedById: string | null;
  source: string | null;
  legacyPresence: boolean;
};

const statusLabels: Record<AttendanceStatus, string> = {
  PRESENT: "Présent",
  ABSENT: "Absent",
  LATE: "En retard",
  EXCUSED: "Excusé",
};

type Draft = { status: AttendanceStatus | ""; justification: string };

export function AttendanceSheet({
  activityId,
  initialMembers,
  canRecord,
  closed,
  expected,
  legacyReadOnly = false,
}: {
  activityId: string;
  initialMembers: AttendanceMember[];
  canRecord: boolean;
  closed: boolean;
  expected: number;
  legacyReadOnly?: boolean;
}) {
  const router = useRouter();
  const [members, setMembers] = useState(initialMembers);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("fr");
    return members.filter((member) => `${member.firstName} ${member.lastName} ${member.team ?? ""} ${member.section}`.toLocaleLowerCase("fr").includes(needle));
  }, [members, query]);
  const recordedCount = members.filter((member) => member.status !== null).length;

  function draftFor(member: AttendanceMember): Draft {
    return drafts[member.personId] ?? { status: member.status ?? "", justification: member.justification ?? "" };
  }

  function updateDraft(member: AttendanceMember, update: Partial<Draft>) {
    setDrafts((current) => ({
      ...current,
      [member.personId]: { ...draftFor(member), ...update },
    }));
  }

  async function save(member: AttendanceMember) {
    const draft = draftFor(member);
    if (!canRecord || closed || saving || !member.participantId || !draft.status) return;
    if (draft.status === "EXCUSED" && !draft.justification.trim()) {
      setFeedback("Une justification est obligatoire pour un participant excusé.");
      return;
    }
    setSaving(member.personId);
    setFeedback("");
    try {
      const response = await fetch(`/api/activities/${activityId}/presences`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ participantId: member.participantId, status: draft.status, justification: draft.justification.trim() || null }),
      });
      const result = await response.json().catch(() => null) as { data?: { status?: AttendanceStatus }; error?: { message?: string } } | null;
      if (!response.ok) throw new Error(result?.error?.message ?? "Le pointage n’a pas été enregistré.");
      const status = result?.data?.status ?? draft.status;
      setMembers((current) => current.map((item) => item.personId === member.personId
        ? { ...item, status, justification: draft.justification.trim() || null, legacyPresence: false }
        : item));
      setDrafts((current) => ({ ...current, [member.personId]: { ...draft, status } }));
      setFeedback("Pointage enregistré.");
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Le serveur ne répond pas. Réessayez.");
    } finally {
      setSaving(null);
    }
  }

  async function closeSheet() {
    if (!canRecord || closed || saving || !window.confirm("Clôturer cette feuille ? Les personnes non pointées resteront sans statut.")) return;
    setSaving("__close__");
    setFeedback("");
    try {
      const response = await fetch(`/api/activities/${activityId}/presences/close`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      const result = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      if (!response.ok) throw new Error(result?.error?.message ?? "La feuille n’a pas été clôturée.");
      setFeedback("Feuille clôturée.");
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Le serveur ne répond pas. Réessayez.");
    } finally {
      setSaving(null);
    }
  }

  return <section className="mt-6 overflow-hidden rounded-3xl border border-outline-variant bg-surface-container-lowest">
    <header className="grid gap-4 border-b border-outline-variant p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:p-6">
      <div><h2 className="font-title-lg text-title-lg text-primary">Feuille d’émargement</h2><p className="mt-1 text-sm text-on-surface-variant">La liste provient des participants persistés au gel du roster.</p></div>
      <label className="block"><span className="sr-only">Rechercher un participant</span><input value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder="Rechercher un nom…" className="min-h-11 w-full rounded-full border border-outline-variant bg-surface px-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:w-64" /></label>
    </header>

    <div className="grid grid-cols-3 divide-x divide-outline-variant border-b border-outline-variant bg-surface-container-low text-center">
      <div className="p-3"><p className="text-xl font-bold tabular-nums text-primary">{expected}</p><p className="text-xs text-on-surface-variant">attendus</p></div>
      <div className="p-3"><p className="text-xl font-bold tabular-nums text-green-800">{recordedCount}</p><p className="text-xs text-on-surface-variant">pointés</p></div>
      <div className="p-3"><p className="text-xl font-bold tabular-nums text-secondary">{members.length - recordedCount}</p><p className="text-xs text-on-surface-variant">non pointés</p></div>
    </div>

    {legacyReadOnly && <p role="status" className="border-b border-outline-variant bg-amber-50 px-5 py-3 text-sm text-amber-950">Ancienne feuille : les données existantes sont consultables en lecture seule. Aucun roster historique n’a été reconstitué.</p>}
    {closed && <p role="status" className="border-b border-outline-variant px-5 py-3 text-sm font-medium text-on-surface-variant">Feuille clôturée. Les modifications ordinaires sont désactivées.</p>}
    {!legacyReadOnly && !closed && !canRecord && <p role="status" className="border-b border-outline-variant px-5 py-3 text-sm text-on-surface-variant">Vous pouvez consulter cette feuille, mais vous ne disposez pas du droit de pointage sur ce périmètre.</p>}
    {feedback && <p aria-live="polite" role="status" className="border-b border-outline-variant px-5 py-3 text-sm text-on-surface-variant">{feedback}</p>}

    {!members.length ? <div className="p-8 text-center"><h3 className="font-semibold text-primary">Aucun participant dans le roster gelé</h3></div> : !filtered.length ? <p className="p-8 text-center text-sm text-on-surface-variant">Aucun participant ne correspond à cette recherche.</p> : <ul className="divide-y divide-outline-variant">{filtered.map((member) => {
      const draft = draftFor(member);
      const busy = saving === member.personId;
      const readOnly = !canRecord || closed || legacyReadOnly || !member.participantId;
      return <li key={member.participantId ?? member.personId} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(15rem,auto)] sm:items-start sm:px-5">
        <div className="min-w-0"><p className="truncate font-semibold text-primary">{member.firstName} {member.lastName}</p><p className="mt-1 truncate text-xs text-on-surface-variant">{[member.grade, member.parish, member.section, member.team].filter(Boolean).join(" · ")}</p><p className="mt-1 text-xs font-medium text-on-surface-variant">{member.status ? statusLabels[member.status] : "Non pointé"}{member.legacyPresence ? " · ancienne donnée" : ""}</p></div>
        <div className="grid gap-2">
          <label className="block"><span className="sr-only">Statut de {member.firstName} {member.lastName}</span><select aria-label={`Statut de ${member.firstName} ${member.lastName}`} value={draft.status} disabled={readOnly || busy} onChange={(event) => updateDraft(member, { status: event.target.value as AttendanceStatus | "" })} className="min-h-11 w-full rounded-xl border border-outline-variant bg-surface px-3 text-sm disabled:bg-surface-container-low sm:min-w-56"><option value="">Non pointé</option><option value="PRESENT">Présent</option><option value="ABSENT">Absent</option><option value="LATE">En retard</option><option value="EXCUSED">Excusé</option></select></label>
          {draft.status === "EXCUSED" && <label className="block"><span className="sr-only">Justification de {member.firstName} {member.lastName}</span><textarea aria-label={`Justification de ${member.firstName} ${member.lastName}`} value={draft.justification} disabled={readOnly || busy} onChange={(event) => updateDraft(member, { justification: event.target.value })} maxLength={500} placeholder="Motif obligatoire" className="min-h-20 w-full rounded-xl border border-outline-variant bg-surface p-3 text-sm disabled:bg-surface-container-low" />{!draft.justification.trim() && <span className="text-xs text-error">Justification obligatoire.</span>}</label>}
          {!readOnly && <button type="button" disabled={busy || !draft.status || (draft.status === "EXCUSED" && !draft.justification.trim())} onClick={() => void save(member)} className="min-h-11 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50">{busy ? "Enregistrement…" : "Enregistrer"}</button>}
        </div>
      </li>;
    })}</ul>}

    {canRecord && !closed && !legacyReadOnly && <footer className="flex flex-col gap-3 border-t border-outline-variant bg-surface-container-low p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"><p className="text-sm text-on-surface-variant">Clore même avec des personnes non pointées ne les marquera pas absentes.</p><button type="button" disabled={Boolean(saving)} onClick={() => void closeSheet()} className="min-h-11 rounded-full border border-error/50 px-5 text-sm font-semibold text-error disabled:opacity-50">{saving === "__close__" ? "Clôture…" : "Clôturer la feuille"}</button></footer>}
  </section>;
}
