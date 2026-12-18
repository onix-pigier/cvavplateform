"use client";

import { startTransition, useActionState, useRef, useState, type ReactNode } from "react";
import { reviewPreRegistration, type ReviewState } from "@/app/admin/pre-inscriptions/actions";
import { ConfirmDialog } from "@/components/dashboard/ConfirmDialog";
import { StatusBadge, type BadgeTone } from "@/components/dashboard/StatusBadge";
import { DecisionOutcome, describeOutcome } from "@/components/registration/DecisionOutcome";
import { NOTE_MAX_LENGTH, decisionNoteError } from "@/lib/members/decision-note";

type Request = {
  id: string; referenceCode: string; kind: string; status: string; firstName: string; lastName: string; birthDate: string; sex: string;
  phone: string; email: string | null; guardianFirstName: string | null; guardianLastName: string | null; guardianPhone: string | null;
  guardianRelationship: string | null; originParish: string | null; originMemberNumber: string | null; requestedParishId: string;
  requestedParish: string; doyenne: string; possibleDuplicate: boolean; createdAt: string;
  matchedPersonId: string | null;
  arbitrationCandidates: { id: string; label: string; matchReason: string; parish: string; memberNumber: string; maskedPhone: string }[];
  proposalSectionId: string | null; proposalTeamId: string | null; proposalNote: string | null;
};
type Section = { id: string; parishId: string; name: string; teams: { id: string; name: string }[] };
type Intent = "APPROVE" | "REJECT" | "PROPOSE" | "LINK_EXISTING" | "CREATE_NEW";
/** Décisions définitives, confirmées dans une boîte de dialogue. */
type ConfirmedIntent = Exclude<Intent, "PROPOSE">;

const statusBadges: Record<string, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "À vérifier", tone: "neutral" },
  IN_REVIEW: { label: "En traitement", tone: "info" },
  PENDING_PROPOSAL: { label: "Proposition à valider", tone: "info" },
  ARBITRATION: { label: "Arbitrage diocésain", tone: "warning" },
};

const fieldClass = "mt-1 min-h-11 w-full rounded-xl border bg-surface-container-lowest px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary";
const fieldBorder = (invalid: boolean) => invalid ? "border-error" : "border-outline-variant";

/** Erreur sous un champ, formulée comme telle (« Erreur : … ») pour ne pas reposer sur la couleur. */
function FieldError({ id, message }: { id: string; message: string }) {
  return <p id={id} className="mt-1 text-xs font-medium text-error">Erreur : {message.charAt(0).toLocaleLowerCase("fr")}{message.slice(1)}</p>;
}

function DecisionForm({ request, sections, isSuperAdmin, isParishAdmin, isChef, error, pending, onSubmit }: {
  request: Request; sections: Section[]; isSuperAdmin: boolean; isParishAdmin: boolean; isChef: boolean;
  error?: string; pending: boolean; onSubmit: (data: FormData, intent: Intent) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const sectionRef = useRef<HTMLSelectElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const [sectionId, setSectionId] = useState(request.proposalSectionId ?? "");
  const [matchedPersonId, setMatchedPersonId] = useState(request.matchedPersonId ?? "");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ section?: string; note?: string; intent?: Intent }>({});
  const [confirming, setConfirming] = useState<ConfirmedIntent | null>(null);
  const [lastIntent, setLastIntent] = useState<Intent | null>(null);

  const available = sections.filter((section) => section.parishId === request.requestedParishId);
  const isPendingProposal = request.status === "PENDING_PROPOSAL";
  const isArbitration = request.status === "ARBITRATION";
  const isNewMemberArbitration = isArbitration && request.kind === "NEW_MEMBER" && isSuperAdmin;
  const chefCanPropose = isChef && !isParishAdmin && !isSuperAdmin && !isPendingProposal;
  const canDecide = isPendingProposal ? isParishAdmin || isSuperAdmin : request.status !== "ARBITRATION" || isSuperAdmin;
  if (isPendingProposal && !isParishAdmin && !isSuperAdmin) return <p className="mt-6 rounded-xl bg-secondary-container/50 p-3 text-sm">Proposition transmise à l’administration paroissiale ; aucune appartenance ni aucun compte n’a encore été créé.</p>;
  if (!canDecide) return <p className="mt-6 rounded-xl bg-secondary-container/50 p-3 text-sm">Dossier en arbitrage : seul un administrateur diocésain peut décider.</p>;

  const fullName = `${request.firstName} ${request.lastName}`;
  const proposedSection = available.find((section) => section.id === request.proposalSectionId);
  const chosenSection = available.find((section) => section.id === sectionId);
  const ids = { section: `section-${request.id}`, team: `team-${request.id}`, note: `note-${request.id}`, sectionError: `section-error-${request.id}`, noteError: `note-error-${request.id}` };
  const approveLabel = chefCanPropose ? "Proposer le rattachement" : isPendingProposal ? "Valider la proposition" : request.kind === "TRANSFER" ? "Valider la mutation" : "Approuver et créer";
  const noteLabel = chefCanPropose ? "Motif de décision (facultatif)" : isArbitration ? "Motif de décision (obligatoire)" : "Motif de décision (obligatoire pour refuser)";

  function validate(intent: Intent) {
    const next: { section?: string; note?: string; intent?: Intent } = { intent };
    if (intent !== "REJECT" && !isPendingProposal && !sectionId) next.section = "Choisissez la section réelle avant de décider.";
    const noteError = decisionNoteError(note, intent, isArbitration);
    if (noteError) next.note = noteError;
    setErrors(next);
    if (next.section) sectionRef.current?.focus();
    else if (next.note) noteRef.current?.focus();
    return !next.section && !next.note;
  }

  function submit(intent: Intent) {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    data.set("decision", intent);
    setLastIntent(intent);
    onSubmit(data, intent);
  }

  function requestDecision(intent: Intent) {
    if (!validate(intent)) return;
    // Proposer n'engage rien de définitif : pas de confirmation.
    if (intent === "PROPOSE") submit(intent);
    else setConfirming(intent);
  }

  const dialogCopy: Record<ConfirmedIntent, { title: string; confirm: string; body: ReactNode; tone?: "danger" }> = {
    APPROVE: isPendingProposal
      ? { title: "Valider la proposition ?", confirm: "Confirmer la validation", body: <p>Le rattachement proposé pour {fullName} sera appliqué{proposedSection ? ` (${proposedSection.name})` : ""}.</p> }
      : request.kind === "TRANSFER"
        ? { title: "Valider la mutation ?", confirm: "Confirmer la mutation", body: <p>{fullName} sera rattaché·e à {request.requestedParish}{chosenSection ? `, section ${chosenSection.name}` : ""}. Son compte est conservé.</p> }
        : { title: "Approuver et créer le compte ?", confirm: "Confirmer l’approbation", body: <><p>Un compte militant sera créé pour {fullName}{chosenSection ? `, section ${chosenSection.name}` : ""}.</p><p>Le mot de passe temporaire ne s’affichera qu’une seule fois : préparez-vous à le transmettre.</p></> },
    REJECT: isPendingProposal
      ? { title: "Refuser la proposition ?", confirm: "Confirmer le refus", tone: "danger", body: <><p>La demande de {fullName} reviendra dans la file à traiter.</p><p className="break-words">Motif : « {note.trim()} »</p></> }
      : { title: "Refuser cette demande ?", confirm: "Confirmer le refus", tone: "danger", body: <><p>La demande de {fullName} sera refusée définitivement. Aucun compte ne sera créé.</p><p className="break-words">Motif : « {note.trim()} »</p></> },
    LINK_EXISTING: { title: "Rattacher à la personne existante ?", confirm: "Confirmer le rattachement", body: <p>Le dossier de {fullName} sera rattaché à l’identité sélectionnée ; son compte est conservé.</p> },
    CREATE_NEW: { title: "Confirmer un faux positif ?", confirm: "Confirmer le faux positif", body: <p>Une nouvelle personne et un nouveau compte seront créés pour {fullName}.</p> },
  };
  const busyLabel = (intent: Intent, label: string) => pending && lastIntent === intent ? "Traitement…" : label;

  return <div className="mt-6 border-t border-outline-variant pt-5">
    {/* Pas d'envoi natif : chaque bouton valide ce que sa décision exige, puis confirme. */}
    <form ref={formRef} onSubmit={(event) => event.preventDefault()} className="grid gap-4">
      <input type="hidden" name="requestId" value={request.id} />
      <div className="grid gap-4 lg:grid-cols-3">
        {isPendingProposal ? <>
          <input type="hidden" name="sectionId" value={request.proposalSectionId ?? ""} />
          <input type="hidden" name="teamId" value={request.proposalTeamId ?? ""} />
          <div className="rounded-xl bg-surface-container-low p-3 text-sm lg:col-span-2">
            <p className="text-xs font-semibold text-on-surface-variant">Section proposée</p>
            <p className="mt-1 font-medium">{proposedSection?.name ?? "Section inconnue"}{request.proposalTeamId ? ` · ${proposedSection?.teams.find((team) => team.id === request.proposalTeamId)?.name ?? "Équipe inconnue"}` : ""}</p>
            {request.proposalNote && <p className="mt-1 break-words text-xs text-on-surface-variant">Note : {request.proposalNote}</p>}
          </div>
        </> : <>
          <div>
            <label htmlFor={ids.section} className="text-xs font-semibold">Section réelle *</label>
            <select ref={sectionRef} id={ids.section} name="sectionId" value={sectionId} required aria-invalid={errors.section ? true : undefined} aria-describedby={errors.section ? ids.sectionError : undefined}
              onChange={(event) => { setSectionId(event.target.value); if (event.target.value) setErrors((current) => ({ ...current, section: undefined })); }}
              className={`${fieldClass} ${fieldBorder(Boolean(errors.section))}`}>
              <option value="">Choisir une section</option>
              {available.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
            </select>
            {errors.section ? <FieldError id={ids.sectionError} message={errors.section} /> : !available.length && <p className="mt-1 text-xs text-error">Aucune section disponible dans cette paroisse.</p>}
          </div>
          <div>
            <label htmlFor={ids.team} className="text-xs font-semibold">Équipe (facultatif)</label>
            <select id={ids.team} name="teamId" defaultValue="" className={`${fieldClass} ${fieldBorder(false)}`}>
              <option value="">Aucune / à préciser</option>
              {chosenSection?.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </div>
        </>}
        <div>
          <label htmlFor={ids.note} className="text-xs font-semibold">{noteLabel}</label>
          <input ref={noteRef} id={ids.note} name="note" maxLength={NOTE_MAX_LENGTH} value={note} required={isArbitration}
            aria-invalid={errors.note ? true : undefined} aria-describedby={errors.note ? ids.noteError : undefined}
            onChange={(event) => { setNote(event.target.value); if (errors.note && errors.intent && !decisionNoteError(event.target.value, errors.intent, isArbitration)) setErrors((current) => ({ ...current, note: undefined })); }}
            className={`${fieldClass} ${fieldBorder(Boolean(errors.note))}`}
            placeholder={chefCanPropose ? "Observation pour l’administration" : isArbitration ? "Expliquez la décision d’arbitrage" : "Ex. identité non confirmée"} />
          {errors.note && <FieldError id={ids.noteError} message={errors.note} />}
        </div>
      </div>
      {isNewMemberArbitration && <div>
        <label htmlFor={`matched-person-${request.id}`} className="text-xs font-semibold">Personne potentiellement correspondante</label>
        <select id={`matched-person-${request.id}`} name="matchedPersonId" value={matchedPersonId} onChange={(event) => setMatchedPersonId(event.target.value)} className={`${fieldClass} ${fieldBorder(false)}`}>
          <option value="">Aucune / faux positif</option>
          {request.arbitrationCandidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.label} · {candidate.matchReason} · {candidate.parish} · {candidate.memberNumber} · {candidate.maskedPhone}</option>)}
        </select>
        <p className="mt-1 text-xs text-on-surface-variant">Un téléphone partagé est un simple signal, pas une preuve. Vérifiez l’identité avant de rattacher.</p>
      </div>}
      {error && <p role="alert" className="rounded-xl border border-error/30 bg-error-container/50 p-3 text-sm text-on-error-container">{error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row-reverse sm:flex-wrap sm:justify-start">
        {isNewMemberArbitration ? <>
          <button type="button" onClick={() => requestDecision("LINK_EXISTING")} disabled={pending || !available.length || !matchedPersonId} className="min-h-11 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-50">{busyLabel("LINK_EXISTING", "Rattacher à la personne")}</button>
          <button type="button" onClick={() => requestDecision("CREATE_NEW")} disabled={pending || !available.length} className="min-h-11 rounded-full border border-outline-variant px-5 text-sm font-semibold text-primary disabled:opacity-50">{busyLabel("CREATE_NEW", "Confirmer un faux positif")}</button>
        </> : <button type="button" onClick={() => requestDecision(chefCanPropose ? "PROPOSE" : "APPROVE")} disabled={pending || (!isPendingProposal && !available.length)} className="min-h-11 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary disabled:cursor-wait disabled:opacity-60">{busyLabel(chefCanPropose ? "PROPOSE" : "APPROVE", approveLabel)}</button>}
        {!chefCanPropose && <button type="button" onClick={() => requestDecision("REJECT")} disabled={pending} className="min-h-11 rounded-full border border-outline-variant px-5 text-sm font-semibold text-error disabled:opacity-60">{busyLabel("REJECT", isPendingProposal ? "Refuser la proposition" : "Refuser la demande")}</button>}
      </div>
    </form>
    {confirming && <ConfirmDialog open title={dialogCopy[confirming].title} confirmLabel={dialogCopy[confirming].confirm} tone={dialogCopy[confirming].tone ?? "primary"}
      onConfirm={() => { const intent = confirming; setConfirming(null); submit(intent); }}
      onCancel={() => setConfirming(null)}>{dialogCopy[confirming].body}</ConfirmDialog>}
  </div>;
}

function RequestCard({ request, sections, isSuperAdmin, isParishAdmin, isChef, onSubmitted, onFailed }: {
  request: Request; sections: Section[]; isSuperAdmin: boolean; isParishAdmin: boolean; isChef: boolean;
  onSubmitted: (id: string) => void; onFailed: (id: string) => void;
}) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(async (previous, data) => {
    const result = await reviewPreRegistration(previous, data);
    // Sans décision enregistrée (ex. déjà traitée ailleurs), la carte n'a plus à être épinglée.
    if (result.error) onFailed(request.id);
    return result;
  }, {});
  const [submittedNote, setSubmittedNote] = useState("");
  const outcome = state.success ? describeOutcome(state.success) : null;
  const badge = outcome ? { label: outcome.badge, tone: outcome.tone } : statusBadges[request.status] ?? { label: "À traiter", tone: "neutral" as BadgeTone };

  function handleSubmit(data: FormData) {
    setSubmittedNote(String(data.get("note") ?? "").trim());
    onSubmitted(request.id);
    startTransition(() => action(data));
  }

  return <article className="rounded-feature border border-outline-variant bg-surface-container-lowest p-5 sm:p-7">
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <p className="font-mono text-xs text-on-surface-variant">{request.referenceCode}</p>
        <h2 className="mt-1 break-words font-title-lg text-title-lg text-primary">{request.firstName} {request.lastName}</h2>
      </div>
      <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
    </div>
    {request.possibleDuplicate && !outcome && <p className="mt-4 rounded-xl border border-error/25 bg-error-container/40 p-3 text-sm leading-6 text-on-error-container"><span className="font-semibold">Doublon possible.</span> Aucun nouveau compte ne sera créé sans contrôle ; la décision finale appartient à l’administration diocésaine.</p>}
    <dl className="mt-5 grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
      <div><dt className="text-xs text-on-surface-variant">Paroisse demandée</dt><dd className="mt-1 font-medium">{request.requestedParish}</dd><dd className="text-xs text-on-surface-variant">{request.doyenne}</dd></div>
      <div><dt className="text-xs text-on-surface-variant">Parcours</dt><dd className="mt-1 font-medium">{request.kind === "TRANSFER" ? "Mutation" : "Nouvelle adhésion"}</dd></div>
      <div><dt className="text-xs text-on-surface-variant">Naissance · sexe</dt><dd className="mt-1">{request.birthDate} · {request.sex === "F" ? "Féminin" : "Masculin"}</dd></div>
      <div><dt className="text-xs text-on-surface-variant">Contact</dt><dd className="mt-1 break-words">{request.phone}{request.email ? ` · ${request.email}` : ""}</dd></div>
      {request.kind === "TRANSFER" && <div><dt className="text-xs text-on-surface-variant">Origine et matricule</dt><dd className="mt-1">{request.originParish ?? "Origine inconnue"} · {request.originMemberNumber ?? "Matricule absent"}</dd></div>}
      {request.guardianFirstName && <div><dt className="text-xs text-on-surface-variant">Représentant légal</dt><dd className="mt-1 break-words">{request.guardianFirstName} {request.guardianLastName} · {request.guardianRelationship} · {request.guardianPhone}</dd></div>}
    </dl>
    <p className="mt-4 text-xs text-on-surface-variant">Reçu le {new Date(request.createdAt).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</p>
    {state.success
      ? <DecisionOutcome personName={`${request.firstName} ${request.lastName}`} outcome={state.success} note={submittedNote} />
      : <DecisionForm request={request} sections={sections} isSuperAdmin={isSuperAdmin} isParishAdmin={isParishAdmin} isChef={isChef} error={state.error} pending={pending} onSubmit={handleSubmit} />}
  </article>;
}

export function PreRegistrationQueue({ requests, sections, isSuperAdmin, adminParishIds, isChef }: { requests: Request[]; sections: Section[]; isSuperAdmin: boolean; adminParishIds: string[]; isChef: boolean }) {
  // Une carte décidée dans cette session reste affichée même si la liste serveur
  // est revalidée sans elle : le secret temporaire ne doit pas disparaître.
  const [submittedIds, setSubmittedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [shown, setShown] = useState(requests);
  const [source, setSource] = useState(requests);
  if (source !== requests) {
    const incoming = new Map(requests.map((request) => [request.id, request]));
    const kept = shown.flatMap((request) => incoming.has(request.id) ? [incoming.get(request.id)!] : submittedIds.has(request.id) ? [request] : []);
    const keptIds = new Set(kept.map((request) => request.id));
    setSource(requests);
    setShown([...kept, ...requests.filter((request) => !keptIds.has(request.id))]);
  }
  const markSubmitted = (id: string) => setSubmittedIds((current) => new Set(current).add(id));
  const unmarkSubmitted = (id: string) => setSubmittedIds((current) => {
    const next = new Set(current);
    next.delete(id);
    return next;
  });

  if (!shown.length) return <section className="mt-8 rounded-feature border border-outline-variant bg-surface-container-lowest p-8"><h2 className="font-title-md text-title-md text-primary">Aucune demande en attente</h2><p className="mt-2 text-sm text-on-surface-variant">Les nouveaux dossiers apparaîtront ici après leur transmission.</p></section>;
  return <section className="mt-8 space-y-4" aria-label="Demandes à examiner">
    {shown.map((request) => <RequestCard key={request.id} request={request} sections={sections} isSuperAdmin={isSuperAdmin} isParishAdmin={isSuperAdmin || adminParishIds.includes(request.requestedParishId)} isChef={isChef} onSubmitted={markSubmitted} onFailed={unmarkSubmitted} />)}
  </section>;
}
