"use client";

import { startTransition, useActionState, useRef, useState, type ReactNode } from "react";
import { reviewPreRegistration, type ReviewState } from "@/app/admin/pre-inscriptions/actions";
import { ConfirmDialog } from "@/components/dashboard/ConfirmDialog";
import { StatusBadge, type BadgeTone } from "@/components/dashboard/StatusBadge";
import { DecisionOutcome, describeOutcome } from "@/components/registration/DecisionOutcome";
import { NOTE_MAX_LENGTH, decisionNoteError } from "@/lib/members/decision-note";
import { EmptyState, Fact, Notice, Panel } from "@/components/admin/AdminUi";
import { formatDate, formatDateTime } from "@/components/admin/format";
import { dangerButtonClass, errorTextClass, fieldClass, labelClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";

type Request = {
  id: string; referenceCode: string; kind: string; status: string; firstName: string; lastName: string; birthDate: string; sex: string;
  phone: string; email: string | null; guardianFirstName: string | null; guardianLastName: string | null; guardianPhone: string | null;
  guardianRelationship: string | null; originParish: string | null; originDeanery: string | null; originMemberNumber: string | null; requestedParishId: string;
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
  ARBITRATION: { label: "Doublon possible", tone: "warning" },
};

/** Erreur sous un champ, formulée comme telle (« Erreur : … ») pour ne pas reposer sur la couleur. */
function FieldError({ id, message }: { id: string; message: string }) {
  return <p id={id} className={errorTextClass}>Erreur : {message.charAt(0).toLocaleLowerCase("fr")}{message.slice(1)}</p>;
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
  // Changement de paroisse en arbitrage : le diocèse désigne lui-même la fiche à déplacer.
  const isTransferArbitration = isArbitration && request.kind === "TRANSFER" && isSuperAdmin;
  const chefCanPropose = isChef && !isParishAdmin && !isSuperAdmin && !isPendingProposal;
  const canDecide = isPendingProposal ? isParishAdmin || isSuperAdmin : request.status !== "ARBITRATION" || isSuperAdmin;
  if (isPendingProposal && !isParishAdmin && !isSuperAdmin) return <Notice>Proposition envoyée. La paroisse doit encore décider.</Notice>;
  if (!canDecide) return <Notice>Doublon possible : seule l’administration diocésaine peut décider.</Notice>;

  const fullName = `${request.firstName} ${request.lastName}`;
  const proposedSection = available.find((section) => section.id === request.proposalSectionId);
  const chosenSection = available.find((section) => section.id === sectionId);
  const ids = { section: `section-${request.id}`, team: `team-${request.id}`, note: `note-${request.id}`, sectionError: `section-error-${request.id}`, noteError: `note-error-${request.id}` };
  const approveLabel = chefCanPropose ? "Proposer cette section" : isPendingProposal ? "Valider la proposition" : request.kind === "TRANSFER" ? "Valider le changement" : "Approuver et créer";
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
      ? { title: "Valider la proposition ?", confirm: "Confirmer la validation", body: <p>{fullName} rejoindra la section proposée{proposedSection ? ` (${proposedSection.name})` : ""}.</p> }
      : request.kind === "TRANSFER"
        ? { title: "Valider le changement ?", confirm: "Confirmer le changement", body: <p>{fullName} rejoindra {request.requestedParish}{chosenSection ? `, section ${chosenSection.name}` : ""}. Son compte est conservé.</p> }
        : { title: "Approuver et créer le compte ?", confirm: "Confirmer l’approbation", body: <><p>Un compte militant sera créé pour {fullName}{chosenSection ? `, section ${chosenSection.name}` : ""}.</p><p>Le mot de passe temporaire ne s’affichera qu’une seule fois : préparez-vous à le transmettre.</p></> },
    REJECT: isPendingProposal
      ? { title: "Refuser la proposition ?", confirm: "Confirmer le refus", tone: "danger", body: <><p>La demande de {fullName} reviendra dans la file à traiter.</p><p className="break-words">Motif : « {note.trim()} »</p></> }
      : { title: "Refuser cette demande ?", confirm: "Confirmer le refus", tone: "danger", body: <><p>La demande de {fullName} sera refusée définitivement. Aucun compte ne sera créé.</p><p className="break-words">Motif : « {note.trim()} »</p></> },
    LINK_EXISTING: { title: "C’est la même personne ?", confirm: "Confirmer", body: <p>Le dossier de {fullName} sera joint à la fiche choisie. Son compte est conservé.</p> },
    CREATE_NEW: { title: "Ce n’est pas un doublon ?", confirm: "Créer la personne", body: <p>Une nouvelle fiche et un nouveau compte seront créés pour {fullName}.</p> },
  };
  const busyLabel = (intent: Intent, label: string) => pending && lastIntent === intent ? "Traitement…" : label;

  return <div className="border-t border-marine-900/10 pt-5">
    {/* Pas d'envoi natif : chaque bouton valide ce que sa décision exige, puis confirme. */}
    <form ref={formRef} onSubmit={(event) => event.preventDefault()}>
      <input type="hidden" name="requestId" value={request.id} />
      <div className="grid items-start gap-5 md:grid-cols-2">
        {isPendingProposal ? <>
          <input type="hidden" name="sectionId" value={request.proposalSectionId ?? ""} />
          <input type="hidden" name="teamId" value={request.proposalTeamId ?? ""} />
          <dl><Fact label="Section proposée">{proposedSection?.name ?? "Section inconnue"}{request.proposalTeamId ? `, ${proposedSection?.teams.find((team) => team.id === request.proposalTeamId)?.name ?? "équipe inconnue"}` : ""}{request.proposalNote && <span className="block font-normal">Note : {request.proposalNote}</span>}</Fact></dl>
        </> : <>
          <div className="min-w-0">
            <label htmlFor={ids.section} className={labelClass}>Section réelle *</label>
            <select ref={sectionRef} id={ids.section} name="sectionId" value={sectionId} required aria-invalid={errors.section ? true : undefined} aria-describedby={errors.section ? ids.sectionError : undefined}
              onChange={(event) => { setSectionId(event.target.value); if (event.target.value) setErrors((current) => ({ ...current, section: undefined })); }}
              className={fieldClass(Boolean(errors.section))}>
              <option value="">Choisir une section</option>
              {available.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
            </select>
            {errors.section ? <FieldError id={ids.sectionError} message={errors.section} /> : !available.length && <p className={errorTextClass}>Contactez l’administration diocésaine.</p>}
          </div>
          <div className="min-w-0">
            <label htmlFor={ids.team} className={labelClass}>Équipe (facultatif)</label>
            <select id={ids.team} name="teamId" defaultValue="" className={fieldClass()}>
              <option value="">Aucune ou à préciser</option>
              {chosenSection?.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </div>
        </>}
        {(isNewMemberArbitration || isTransferArbitration) && <div className="min-w-0 md:col-span-2">
          <label htmlFor={`matched-person-${request.id}`} className={labelClass}>{isTransferArbitration ? "Fiche de la personne qui change de paroisse *" : "Fiche déjà enregistrée qui ressemble"}</label>
          <select id={`matched-person-${request.id}`} name="matchedPersonId" value={matchedPersonId} onChange={(event) => setMatchedPersonId(event.target.value)} aria-describedby={`matched-aide-${request.id}`} className={fieldClass()}>
            <option value="">{isTransferArbitration ? "Choisir la fiche" : "Aucune, c’est une autre personne"}</option>
            {request.arbitrationCandidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.label} ({candidate.matchReason}), {candidate.parish}, {candidate.memberNumber}, {candidate.maskedPhone}</option>)}
          </select>
          <p id={`matched-aide-${request.id}`} className="mt-2 text-[14px] leading-snug">{isTransferArbitration ? "Joignez la personne au numéro de sa fiche avant de valider : la demande peut venir de quelqu’un d’autre." : "Un même téléphone ne suffit pas : des frères et sœurs le partagent souvent. Vérifiez l’identité."}</p>
        </div>}
        <div className="min-w-0 md:col-span-2">
          <label htmlFor={ids.note} className={labelClass}>{noteLabel}</label>
          <input ref={noteRef} id={ids.note} name="note" maxLength={NOTE_MAX_LENGTH} value={note} required={isArbitration}
            aria-invalid={errors.note ? true : undefined} aria-describedby={errors.note ? ids.noteError : undefined}
            onChange={(event) => { setNote(event.target.value); if (errors.note && errors.intent && !decisionNoteError(event.target.value, errors.intent, isArbitration)) setErrors((current) => ({ ...current, note: undefined })); }}
            className={fieldClass(Boolean(errors.note))}
            placeholder={chefCanPropose ? "Remarque pour la paroisse" : isArbitration ? "Expliquez votre décision" : "Ex. identité non confirmée"} />
          {errors.note && <FieldError id={ids.noteError} message={errors.note} />}
        </div>
      </div>
      {error && <Notice tone="error" className="mt-5">{error}</Notice>}
      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {isNewMemberArbitration ? <>
          <button type="button" onClick={() => requestDecision("LINK_EXISTING")} disabled={pending || !available.length || !matchedPersonId} className={toolButtonClass}>{busyLabel("LINK_EXISTING", "C’est la même personne")}</button>
          <button type="button" onClick={() => requestDecision("CREATE_NEW")} disabled={pending || !available.length} className={secondaryButtonClass}>{busyLabel("CREATE_NEW", "Ce n’est pas un doublon")}</button>
        </> : <button type="button" onClick={() => requestDecision(chefCanPropose ? "PROPOSE" : "APPROVE")} disabled={pending || (!isPendingProposal && !available.length) || (isTransferArbitration && !matchedPersonId)} className={toolButtonClass}>{busyLabel(chefCanPropose ? "PROPOSE" : "APPROVE", approveLabel)}</button>}
        {!chefCanPropose && <button type="button" onClick={() => requestDecision("REJECT")} disabled={pending} className={dangerButtonClass}>{busyLabel("REJECT", isPendingProposal ? "Refuser la proposition" : "Refuser la demande")}</button>}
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

  return <article className="forme-a grid gap-5 bg-white/70 p-5 shadow-pose sm:p-7">
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <h2 className="break-words text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-marine-950">{request.firstName} {request.lastName}</h2>
        <p className="mt-1 text-[15px] leading-6">{request.kind === "TRANSFER" ? "Changement de paroisse" : "Nouvelle adhésion"}, reçue le {formatDateTime(new Date(request.createdAt))}. Dossier {request.referenceCode}</p>
      </div>
      <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
    </div>
    {request.possibleDuplicate && !outcome && (request.kind === "TRANSFER"
      ? <Notice><strong>À vérifier par le diocèse.</strong> Le matricule manque ou ne correspond pas à la paroisse de provenance. L’administration diocésaine retrouve la personne avant de valider.</Notice>
      : <Notice><strong>Doublon possible.</strong> Une personne semblable existe déjà. L’administration diocésaine décide avant toute création de compte.</Notice>)}
    <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {request.kind === "TRANSFER" && <Fact label="Paroisse de provenance">{request.originParish ?? "Paroisse inconnue"}{request.originDeanery && <span className="block font-normal">{request.originDeanery}</span>}<span className="block font-normal">Matricule : {request.originMemberNumber ?? "non indiqué"}</span></Fact>}
      <Fact label={request.kind === "TRANSFER" ? "Paroisse de destination" : "Paroisse demandée"}>{request.requestedParish}<span className="block font-normal">{request.doyenne}</span></Fact>
      <Fact label="Naissance et sexe">{formatDate(new Date(request.birthDate))}, {request.sex === "F" ? "féminin" : "masculin"}</Fact>
      <Fact label="Contact">{request.phone}{request.email && <span className="block break-all font-normal">{request.email}</span>}</Fact>
      {request.guardianFirstName && <Fact label="Représentant légal">{request.guardianFirstName} {request.guardianLastName} ({request.guardianRelationship})<span className="block font-normal">{request.guardianPhone}</span></Fact>}
    </dl>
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

  if (!shown.length) return <Panel flush><EmptyState title="Aucune demande en attente">Les pré-inscriptions envoyées depuis le portail public arrivent ici.</EmptyState></Panel>;
  return <section className="grid gap-6" aria-label="Demandes à examiner">
    {shown.map((request) => <RequestCard key={request.id} request={request} sections={sections} isSuperAdmin={isSuperAdmin} isParishAdmin={isSuperAdmin || adminParishIds.includes(request.requestedParishId)} isChef={isChef} onSubmitted={markSubmitted} onFailed={unmarkSubmitted} />)}
  </section>;
}
