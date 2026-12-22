"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/dashboard/ConfirmDialog";
import { EmptyState } from "@/components/admin/AdminUi";
import { dangerButtonClass, errorTextClass, fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";
import { normalizeSearchText } from "@/lib/portal/directory";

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
const CLOSED_MESSAGE = "Feuille clôturée. Les pointages ne sont plus modifiables.";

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
    const needle = normalizeSearchText(query);
    return members.filter((member) => normalizeSearchText(`${member.firstName} ${member.lastName} ${member.team ?? ""} ${member.section}`).includes(needle));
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

  return <section aria-labelledby="feuille-appel" className="forme-a overflow-hidden bg-white/70 shadow-pose">
    <header className="flex flex-col gap-4 px-5 pb-5 pt-5 sm:flex-row sm:items-end sm:justify-between sm:px-7 sm:pt-6">
      <div><h2 id="feuille-appel" ref={headingRef} tabIndex={-1} className="text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-marine-950 focus:outline-none">Feuille d’appel</h2><p className="mt-1 text-[15px] tabular-nums leading-6"><strong>{recordedCount}</strong> pointé{recordedCount > 1 ? "s" : ""} sur {expected} attendu{expected > 1 ? "s" : ""}{unrecordedCount > 0 ? <>, reste <strong>{unrecordedCount}</strong></> : null}.</p></div>
      <div className="sm:w-72"><label htmlFor="chercher-appel" className={labelClass}>Chercher un participant</label><input id="chercher-appel" value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder="Prénom ou nom" className={fieldClass()} /></div>
    </header>

    {legacyReadOnly && <p className="border-t border-marine-900/10 bg-ciel-100 px-5 py-3 text-[15px] sm:px-7">Activité ancienne : les pointages se consultent, sans modification possible.</p>}
    {!legacyReadOnly && !isClosed && !canRecord && <p className="border-t border-marine-900/10 bg-ciel-100 px-5 py-3 text-[15px] sm:px-7">Vous pouvez consulter cette feuille. Votre rôle ne permet pas de faire l’appel ici.</p>}
    {/* Seule région annoncée, permanente : dernier retour (pointage, erreur) ou état clôturé. Les erreurs restent aussi sous leur ligne. */}
    <div role="status" aria-live="polite" className={statusMessage ? `border-t border-marine-900/10 px-5 py-3 text-[15px] font-medium sm:px-7 ${statusMessage.tone === "error" ? "bg-sable-100 text-laterite-800" : "bg-ciel-100 text-marine-950"}` : undefined}>{statusMessage?.text}</div>

    {!members.length ? <div className="border-t border-marine-900/10"><EmptyState title="Aucun participant sur cette feuille" /></div> : !filtered.length ? <div className="border-t border-marine-900/10"><EmptyState title="Aucun participant ne correspond">Vérifiez l’orthographe du nom.</EmptyState></div> : <ul className="divide-y divide-marine-900/10 border-t border-marine-900/10">{filtered.map((member) => {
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
      return <li key={rowKey} aria-busy={busy} className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-start md:gap-6 md:px-7">
        <div className="min-w-0">
          <p className="text-[17px] font-bold leading-snug text-marine-950">{name}</p>
          <p className="mt-0.5 text-[14px] leading-5">{[member.grade, member.parish, member.section, member.team].filter(Boolean).join(" · ")}</p>
          {(stateText || member.legacyPresence) && <p className="mt-1 text-[14px] font-semibold text-marine-950">{[stateText, member.legacyPresence ? "ancienne donnée" : null].filter(Boolean).join(" · ")}</p>}
        </div>
        <fieldset
          disabled={readOnly}
          aria-describedby={rowError ? errorId : undefined}
          className="min-w-0 md:w-[25rem]"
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
              <span className="flex min-h-11 cursor-pointer select-none items-center justify-center rounded-2xl border-2 border-marine-900/20 bg-sable-50 px-2 text-center text-[15px] font-medium text-marine-950 transition-colors hover:border-marine-900/50 peer-checked:border-marine-900 peer-checked:bg-marine-900 peer-checked:font-bold peer-checked:text-sable-50 peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-foulard-500 peer-disabled:cursor-default peer-disabled:hover:border-marine-900/20 peer-[:disabled:not(:checked)]:opacity-60 peer-[:disabled:checked]:hover:border-marine-900">{statusLabels[option]}</span>
            </label>)}
          </div>
          {draft.status === "EXCUSED" && <div className="mt-3">
            <label htmlFor={`justification-${rowKey}`} className={labelClass}>Justification de {name} <span aria-hidden="true" className="font-normal">(obligatoire)</span></label>
            <textarea id={`justification-${rowKey}`} readOnly={busy} aria-describedby={justificationMissing && !readOnly ? `justification-aide-${rowKey}` : undefined} aria-invalid={justificationMissing && !readOnly ? true : undefined} required value={draft.justification} onChange={(event) => updateDraft(member, { justification: event.target.value })} maxLength={500} placeholder="Motif de l’absence" className={`${fieldClass()} min-h-20`} />
            {justificationMissing && !readOnly && <span id={`justification-aide-${rowKey}`} className="mt-1 block text-[14px]">Indiquez le motif pour enregistrer l’excuse.</span>}
          </div>}
          {rowError && <p id={errorId} className={errorTextClass}>{rowError}</p>}
          {!readOnly && pending && draft.status && <button type="button" aria-label={`Enregistrer le pointage de ${name}`} disabled={busy || justificationMissing} onClick={() => void save(member)} className={`mt-3 w-full sm:w-auto ${toolButtonClass}`}>{busy ? "Enregistrement…" : "Enregistrer"}</button>}
        </fieldset>
      </li>;
    })}</ul>}

    {canRecord && !isClosed && !legacyReadOnly && <footer className="flex flex-col gap-3 border-t border-marine-900/10 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
      <p className="max-w-lg text-[15px] leading-6">L’appel est terminé ? Clôturez la feuille. Les personnes non pointées ne seront pas marquées absentes.</p>
      <button type="button" disabled={closing || anySaving} onClick={() => setConfirmClose(true)} className={`shrink-0 ${dangerButtonClass}`}>{closing ? "Clôture…" : "Clôturer la feuille"}</button>
      <ConfirmDialog open={confirmClose} tone="danger" title="Clôturer la feuille d’appel ?" confirmLabel="Confirmer la clôture" onConfirm={() => void closeSheet()} onCancel={() => setConfirmClose(false)}>
        <p>{unrecordedCount > 0
          ? `${unrecordedCount} personne${unrecordedCount > 1 ? "s" : ""} non pointée${unrecordedCount > 1 ? "s" : ""} rester${unrecordedCount > 1 ? "ont" : "a"} sans statut : ${unrecordedCount > 1 ? "elles ne seront pas marquées absentes" : "elle ne sera pas marquée absente"}.`
          : "Toutes les personnes attendues sont pointées."}</p>
        {pendingCount > 0 && <p className="font-semibold text-laterite-700">{pendingCount} sélection{pendingCount > 1 ? "s" : ""} non enregistrée{pendingCount > 1 ? "s" : ""} {pendingCount > 1 ? "seront perdues" : "sera perdue"} : annulez puis enregistrez-{pendingCount > 1 ? "les" : "la"} avant de clôturer.</p>}
        <p>Après la clôture, les pointages ne seront plus modifiables depuis cette feuille.</p>
      </ConfirmDialog>
    </footer>}
  </section>;
}
