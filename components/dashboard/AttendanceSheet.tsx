"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/dashboard/ConfirmDialog";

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
const statusOptions: AttendanceStatus[] = ["PRESENT", "ABSENT", "LATE", "EXCUSED"];
const CLOSED_MESSAGE = "Feuille clôturée. Les modifications ordinaires sont désactivées.";

type Draft = { status: AttendanceStatus | ""; justification: string };
type Feedback = { text: string; tone: "info" | "error" } | null;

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
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [closing, setClosing] = useState(false);
  const [closedNow, setClosedNow] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Ligne dont la radio cochée doit reprendre le focus après un enregistrement (le bouton Enregistrer disparaît).
  const focusAfterSave = useRef<string | null>(null);
  // Les flèches déplacent la sélection d'un groupe radio : on n'enregistre pas à chaque pas.
  const arrowNavigation = useRef(false);
  const isClosed = closed || closedNow;
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("fr");
    return members.filter((member) => `${member.firstName} ${member.lastName} ${member.team ?? ""} ${member.section}`.toLocaleLowerCase("fr").includes(needle));
  }, [members, query]);
  const recordedCount = members.filter((member) => member.status !== null).length;
  const unrecordedCount = members.length - recordedCount;
  const anySaving = Object.values(savingIds).some(Boolean);
  const statusMessage = feedback ?? (isClosed ? { text: CLOSED_MESSAGE, tone: "info" as const } : null);
  const pendingCount = members.filter((member) => !isReadOnly(member) && isPending(member)).length;

  useEffect(() => {
    const rowKey = focusAfterSave.current;
    if (!rowKey) return;
    focusAfterSave.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    document.querySelector<HTMLInputElement>(`input[name="${CSS.escape(`statut-${rowKey}`)}"]:checked`)?.focus();
  }, [members]);

  useEffect(() => {
    // Le pied de page (et son bouton) disparaît à la clôture : le focus revient au titre de la feuille.
    if (closedNow) headingRef.current?.focus();
  }, [closedNow]);

  function draftFor(member: AttendanceMember): Draft {
    return drafts[member.personId] ?? { status: member.status ?? "", justification: member.justification ?? "" };
  }

  function updateDraft(member: AttendanceMember, update: Partial<Draft>) {
    setDrafts((current) => ({ ...current, [member.personId]: { ...draftFor(member), ...update } }));
  }

  function discardDraft(member: AttendanceMember) {
    setDrafts((current) => {
      const next = { ...current };
      delete next[member.personId];
      return next;
    });
  }

  function isReadOnly(member: AttendanceMember) {
    return !canRecord || isClosed || legacyReadOnly || !member.participantId;
  }

  function isPending(member: AttendanceMember) {
    const draft = draftFor(member);
    return draft.status !== (member.status ?? "")
      || (draft.status === "EXCUSED" && draft.justification.trim() !== (member.justification ?? ""));
  }

  function setRowError(member: AttendanceMember, message: string | null) {
    setRowErrors((current) => {
      const next = { ...current };
      if (message) next[member.personId] = message;
      else delete next[member.personId];
      return next;
    });
  }

  function choose(member: AttendanceMember, status: AttendanceStatus) {
    const viaArrows = arrowNavigation.current;
    arrowNavigation.current = false;
    if (isReadOnly(member) || savingIds[member.personId]) return;
    updateDraft(member, { status });
    // Présent, Absent, En retard : un seul geste. Excusé attend la justification.
    if (status !== "EXCUSED" && !viaArrows) void save(member, { status, justification: "" });
  }

  async function save(member: AttendanceMember, draft: Draft = draftFor(member)) {
    if (isReadOnly(member) || savingIds[member.personId] || !draft.status) return;
    const name = `${member.firstName} ${member.lastName}`;
    const justification = draft.status === "EXCUSED" ? draft.justification.trim() : "";
    if (draft.status === "EXCUSED" && !justification) {
      setRowError(member, "Une justification est obligatoire pour un participant excusé.");
      return;
    }
    setSavingIds((current) => ({ ...current, [member.personId]: true }));
    setRowError(member, null);
    try {
      const response = await fetch(`/api/activities/${activityId}/presences`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ participantId: member.participantId, status: draft.status, justification: justification || null }),
      });
      const result = await response.json().catch(() => null) as { data?: { status?: AttendanceStatus }; error?: { message?: string } } | null;
      if (!response.ok) throw new Error(result?.error?.message ?? "Le pointage n’a pas été enregistré.");
      const status = result?.data?.status ?? draft.status;
      setMembers((current) => current.map((item) => item.personId === member.personId
        ? { ...item, status, justification: justification || null, legacyPresence: false }
        : item));
      discardDraft(member);
      focusAfterSave.current = member.participantId ?? member.personId;
      setFeedback({ text: `Pointage enregistré. ${name} : ${statusLabels[status]}.`, tone: "info" });
    } catch (error) {
      // Retour à l'état enregistré : l'écran ne doit pas afficher un statut que le serveur a refusé.
      if (draft.status !== "EXCUSED") discardDraft(member);
      const message = error instanceof Error ? error.message : "Le serveur ne répond pas. Réessayez.";
      setRowError(member, message);
      setFeedback({ text: `Pointage non enregistré pour ${name} : ${message}`, tone: "error" });
    } finally {
      setSavingIds((current) => ({ ...current, [member.personId]: false }));
    }
  }

  async function closeSheet() {
    setConfirmClose(false);
    if (!canRecord || isClosed || closing || anySaving) return;
    setClosing(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/activities/${activityId}/presences/close`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      const result = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      if (!response.ok) throw new Error(result?.error?.message ?? "La feuille n’a pas été clôturée.");
      setClosedNow(true);
      router.refresh();
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Le serveur ne répond pas. Réessayez.", tone: "error" });
    } finally {
      setClosing(false);
    }
  }

  return <section className="mt-6 overflow-hidden rounded-3xl border border-outline-variant bg-surface-container-lowest">
    <header className="grid gap-4 border-b border-outline-variant p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:p-6">
      <div><h2 ref={headingRef} tabIndex={-1} className="font-title-lg text-title-lg text-primary focus:outline-none">Feuille d’émargement</h2><p className="mt-1 text-sm text-on-surface-variant">La liste provient des participants persistés au gel du roster.</p></div>
      <label className="block"><span className="sr-only">Rechercher un participant</span><input value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder="Rechercher un nom…" className="min-h-11 w-full rounded-full border border-outline-variant bg-surface px-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:w-64" /></label>
    </header>

    <div className="grid grid-cols-3 divide-x divide-outline-variant border-b border-outline-variant bg-surface-container-low text-center">
      <div className="p-3"><p className="text-xl font-bold tabular-nums text-on-surface">{expected}</p><p className="text-xs text-on-surface-variant">attendus</p></div>
      <div className="p-3"><p className="text-xl font-bold tabular-nums text-primary">{recordedCount}</p><p className="text-xs text-on-surface-variant">pointés</p></div>
      <div className="p-3"><p className="text-xl font-bold tabular-nums text-secondary">{unrecordedCount}</p><p className="text-xs text-on-surface-variant">non pointés</p></div>
    </div>

    {legacyReadOnly && <p className="border-b border-outline-variant bg-tertiary-fixed px-5 py-3 text-sm text-on-tertiary-fixed">Ancienne feuille : les données existantes sont consultables en lecture seule. Aucun roster historique n’a été reconstitué.</p>}
    {!legacyReadOnly && !isClosed && !canRecord && <p className="border-b border-outline-variant px-5 py-3 text-sm text-on-surface-variant">Vous pouvez consulter cette feuille, mais vous ne disposez pas du droit de pointage sur ce périmètre.</p>}
    {/* Seule région annoncée, permanente : dernier retour (pointage, erreur) ou état clôturé. Les erreurs restent aussi sous leur ligne. */}
    <div role="status" aria-live="polite" className={statusMessage ? `border-b border-outline-variant px-5 py-3 text-sm ${statusMessage.tone === "error" ? "bg-error-container text-on-error-container" : "font-medium text-on-surface-variant"}` : undefined}>{statusMessage?.text}</div>

    {!members.length ? <div className="p-8 text-center"><h3 className="font-semibold text-primary">Aucun participant dans le roster gelé</h3></div> : !filtered.length ? <p className="p-8 text-center text-sm text-on-surface-variant">Aucun participant ne correspond à cette recherche.</p> : <ul className="divide-y divide-outline-variant">{filtered.map((member) => {
      const draft = draftFor(member);
      const busy = Boolean(savingIds[member.personId]);
      const readOnly = isReadOnly(member);
      const name = `${member.firstName} ${member.lastName}`;
      const rowKey = member.participantId ?? member.personId;
      const justificationMissing = draft.status === "EXCUSED" && !draft.justification.trim();
      const pending = isPending(member);
      const rowError = rowErrors[member.personId];
      const errorId = `pointage-erreur-${rowKey}`;
      const stateText = busy ? "Enregistrement…" : !readOnly && pending ? "Modification non enregistrée" : member.status ? null : "Non pointé";
      return <li key={rowKey} aria-busy={busy} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-6 sm:px-5">
        <div className="min-w-0">
          <p className="truncate font-semibold text-primary">{name}</p>
          <p className="mt-1 truncate text-xs text-on-surface-variant">{[member.grade, member.parish, member.section, member.team].filter(Boolean).join(" · ")}</p>
          {(stateText || member.legacyPresence) && <p className="mt-1 text-xs font-medium text-on-surface-variant">{[stateText, member.legacyPresence ? "ancienne donnée" : null].filter(Boolean).join(" · ")}</p>}
        </div>
        <fieldset
          disabled={readOnly}
          aria-describedby={rowError ? errorId : undefined}
          className="min-w-0 sm:w-[26rem]"
          onKeyDown={(event) => { arrowNavigation.current = event.key.startsWith("Arrow"); }}
          onKeyUp={() => { arrowNavigation.current = false; }}
        >
          <legend className="sr-only">Statut de {name}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {statusOptions.map((option) => <label key={option} className="relative">
              <input
                type="radio"
                name={`statut-${rowKey}`}
                value={option}
                checked={draft.status === option}
                onChange={() => choose(member, option)}
                className="peer sr-only"
              />
              <span className="flex min-h-11 cursor-pointer select-none items-center justify-center rounded-xl border border-outline-variant bg-surface px-2 text-center text-sm font-medium text-on-surface transition-colors duration-150 hover:border-outline peer-checked:border-primary peer-checked:bg-primary peer-checked:font-semibold peer-checked:text-on-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:cursor-default peer-disabled:hover:border-outline-variant peer-[:disabled:not(:checked)]:text-on-surface-variant peer-[:disabled:not(:checked)]:opacity-60 motion-reduce:transition-none">{statusLabels[option]}</span>
            </label>)}
          </div>
          {draft.status === "EXCUSED" && <div className="mt-3 grid gap-1">
            <label htmlFor={`justification-${rowKey}`} className="text-sm font-medium text-on-surface">Justification de {name} <span aria-hidden="true" className="font-normal text-on-surface-variant">(obligatoire)</span></label>
            <textarea id={`justification-${rowKey}`} readOnly={busy} aria-describedby={justificationMissing && !readOnly ? `justification-aide-${rowKey}` : undefined} aria-invalid={justificationMissing && !readOnly ? true : undefined} required value={draft.justification} onChange={(event) => updateDraft(member, { justification: event.target.value })} maxLength={500} placeholder="Motif de l’absence" className="min-h-20 w-full rounded-xl border border-outline-variant bg-surface p-3 text-sm disabled:bg-surface-container-low" />
            {justificationMissing && !readOnly && <span id={`justification-aide-${rowKey}`} className="text-xs text-error">Indiquez le motif pour enregistrer l’excuse.</span>}
          </div>}
          {rowError && <p id={errorId} className="mt-2 text-xs font-medium text-error">{rowError}</p>}
          {!readOnly && pending && draft.status && <button type="button" aria-label={`Enregistrer le pointage de ${name}`} disabled={busy || justificationMissing} onClick={() => void save(member)} className="mt-3 min-h-11 w-full rounded-full bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50 sm:w-auto">{busy ? "Enregistrement…" : "Enregistrer"}</button>}
        </fieldset>
      </li>;
    })}</ul>}

    {canRecord && !isClosed && !legacyReadOnly && <footer className="flex flex-col gap-3 border-t border-outline-variant bg-surface-container-low p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <p className="text-sm text-on-surface-variant">Clore même avec des personnes non pointées ne les marquera pas absentes.</p>
      <button type="button" disabled={closing || anySaving} onClick={() => setConfirmClose(true)} className="min-h-11 rounded-full border border-error/50 px-5 text-sm font-semibold text-error disabled:opacity-50">{closing ? "Clôture…" : "Clôturer la feuille"}</button>
      <ConfirmDialog open={confirmClose} tone="danger" title="Clôturer la feuille d’émargement ?" confirmLabel="Confirmer la clôture" onConfirm={() => void closeSheet()} onCancel={() => setConfirmClose(false)}>
        <p>{unrecordedCount > 0
          ? `${unrecordedCount} personne${unrecordedCount > 1 ? "s" : ""} non pointée${unrecordedCount > 1 ? "s" : ""} rester${unrecordedCount > 1 ? "ont" : "a"} sans statut : ${unrecordedCount > 1 ? "elles ne seront pas marquées absentes" : "elle ne sera pas marquée absente"}.`
          : "Toutes les personnes attendues sont pointées."}</p>
        {pendingCount > 0 && <p className="font-medium text-error">{pendingCount} sélection{pendingCount > 1 ? "s" : ""} non enregistrée{pendingCount > 1 ? "s" : ""} {pendingCount > 1 ? "seront perdues" : "sera perdue"} : annulez puis enregistrez-{pendingCount > 1 ? "les" : "la"} avant de clôturer.</p>}
        <p>Après la clôture, les pointages ne seront plus modifiables depuis cette feuille.</p>
      </ConfirmDialog>
    </footer>}
  </section>;
}
