"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { submitPreRegistration, type PreRegistrationState } from "@/app/(public)/pre-inscription/actions";
import { isUnder18 } from "@/lib/members/age";
import { deaneryLabel } from "@/components/admin/format";
import { keepValues } from "@/components/admin/submit";
import { guardianRelationships } from "@/components/registration/guardian";
import { ArrowIcon, CheckIcon, SpinnerIcon } from "@/components/portal/PortalIcons";
import { Turnstile } from "@/components/portal/Turnstile";
import { buttonDotClass, checkboxClass, errorTextClass, fieldClass, labelClass, primaryButtonClass } from "@/components/portal/form-styles";

type Deanery = { id: string; name: string; paroisses: { id: string; name: string; ville: { name: string } }[] };
const initialState: PreRegistrationState = {};

/** Libellés des champs dans le récapitulatif des erreurs (les messages viennent du serveur). */
const fieldLabels: Record<string, string> = {
  kind: "Parcours",
  firstName: "Prénom(s)",
  lastName: "Nom",
  birthDate: "Date de naissance",
  sex: "Sexe",
  phone: "Téléphone de contact",
  email: "E-mail",
  guardianFirstName: "Prénom(s) du représentant",
  guardianLastName: "Nom du représentant",
  guardianPhone: "Téléphone du représentant",
  guardianRelationship: "Lien avec le jeune",
  guardianEmail: "E-mail du représentant",
  originParishId: "Paroisse de provenance",
  originMemberNumber: "Matricule actuel",
  requestedParishId: "Paroisse souhaitée",
  consent: "Confirmation",
};

function Field({ id, label, error, className = "", children }: { id: string; label: ReactNode; error?: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className={labelClass}>{label}</label>
      {children}
      {error && <p id={`${id}-error`} className={errorTextClass}>{error}</p>}
    </div>
  );
}

const noSubscribe = () => () => {};

/** Doyenné d'abord, puis ses seules paroisses. Sans JavaScript, le filtre ne marche pas : toutes les paroisses, rangées par doyenné. */
function ParishChoice({ name, label, deaneryLabelText, deaneries, initial = "", initialDeanery = "", error, aria }: { name: string; label: string; deaneryLabelText: string; deaneries: Deanery[]; initial?: string; initialDeanery?: string; error?: string; aria: object }) {
  const filtering = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [deaneryId, setDeaneryId] = useState(() => deaneries.find((deanery) => deanery.paroisses.some((parish) => parish.id === initial) || deanery.id === initialDeanery)?.id ?? "");
  const deanery = deaneries.find((item) => item.id === deaneryId);
  const preselected = deanery?.paroisses.some((parish) => parish.id === initial) ? initial : "";
  const option = (parish: Deanery["paroisses"][number]) => <option key={parish.id} value={parish.id}>{parish.name} · {parish.ville.name}</option>;
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div data-doyenne><Field id={`${name}-doyenne`} label={`${deaneryLabelText} *`}><select id={`${name}-doyenne`} value={deaneryId} required={filtering} onChange={(event) => setDeaneryId(event.target.value)} className={fieldClass()}><option value="" disabled>Choisir un doyenné</option>{deaneries.map((item) => <option key={item.id} value={item.id}>{deaneryLabel(item.name)}</option>)}</select></Field></div>
      <Field id={name} label={`${label} *`} error={error}>
        {filtering
          ? <select key={deaneryId} id={name} name={name} required disabled={!deanery} defaultValue={preselected} className={`${fieldClass(Boolean(error))} disabled:cursor-not-allowed disabled:opacity-60`} {...aria}><option value="" disabled>{deanery ? "Choisir une paroisse" : "Choisissez d’abord le doyenné"}</option>{deanery?.paroisses.map(option)}</select>
          : <select id={name} name={name} required defaultValue={initial} className={fieldClass(Boolean(error))} {...aria}><option value="" disabled>Choisir une paroisse</option>{deaneries.map((item) => <optgroup key={item.id} label={deaneryLabel(item.name)}>{item.paroisses.map(option)}</optgroup>)}</select>}
      </Field>
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="border-b-2 border-marine-900 pb-3 text-[22px] font-extrabold leading-tight text-marine-950">{children}</h2>;
}

export function PreRegistrationForm({ deaneries, parishId, deaneryId, turnstileSiteKey }: { deaneries: Deanery[]; parishId?: string; deaneryId?: string; turnstileSiteKey?: string }) {
  const [state, action, pending] = useActionState(submitPreRegistration, initialState);
  const [kind, setKind] = useState(state.values?.kind ?? "NEW_MEMBER");
  // Un clic avant l'hydratation, ou une radio restaurée par le navigateur, coche le DOM sans passer par React.
  useEffect(() => {
    const checked = document.querySelector<HTMLInputElement>('input[name="kind"]:checked');
    if (checked) setKind(checked.value);
  }, []);
  const transfer = kind === "TRANSFER";
  const [birthDate, setBirthDate] = useState("");
  const minor = isUnder18(new Date(birthDate));
  const today = new Date().toISOString().slice(0, 10);
  // Saisies renvoyées par le serveur : elles ne servent que sans JavaScript, keepValues garde les autres.
  const values = state.values ?? {};
  const field = (name: string) => state.errors?.[name];
  const describe = (name: string) => ({ "aria-invalid": Boolean(field(name)), "aria-describedby": field(name) ? `${name}-error` : undefined });
  const labels: Record<string, string> = transfer ? { ...fieldLabels, requestedParishId: "Paroisse de destination" } : fieldLabels;
  const errorEntries = Object.entries(state.errors ?? {}).map(([name, message]) => ({ name, message }));

  if (state.reference !== undefined) return (
    <section role="status" aria-labelledby="demande-envoyee" className="rounded-[32px_32px_8px_32px] bg-marine-900 p-6 text-sable-50 shadow-pose sm:p-10">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-foulard-500 text-marine-950" aria-hidden="true"><CheckIcon className="h-6 w-6" /></span>
      <h2 id="demande-envoyee" className="mt-6 text-balance text-[clamp(1.75rem,3vw,2.5rem)] font-extrabold leading-[1.05] tracking-[-0.02em]">Merci. Votre demande est enregistrée.</h2>
      {state.reference && (
        <p className="mt-6 rounded-[20px_20px_20px_6px] bg-sable-50 p-4 text-[15px] text-marine-800 sm:p-5">
          Référence à conserver
          <strong className="mt-1 block break-all font-mono text-[22px] font-bold tracking-wide text-marine-950">{state.reference}</strong>
        </p>
      )}
      <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ciel-200">La paroisse choisie examinera le dossier. Si un rapprochement ou un changement de paroisse doit être vérifié, le diocèse pourra intervenir. Aucun accès ne sera créé avant approbation.</p>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link href="/" className="inline-flex min-h-[52px] items-center gap-3 rounded-full bg-sable-50 pl-6 pr-2 font-semibold text-marine-950 transition-colors hover:bg-sable-100">
          Retour au portail
          <span className={buttonDotClass}><ArrowIcon /></span>
        </Link>
        <Link href="/paroisses" className="inline-flex min-h-11 items-center font-semibold text-sable-50 underline decoration-foulard-500 decoration-2 underline-offset-[6px]">Voir l’annuaire des paroisses</Link>
      </div>
    </section>
  );

  const kindOption = (value: "NEW_MEMBER" | "TRANSFER", title: string, text: string) => (
    // Le style suit la radio cochée elle-même : il ne peut pas contredire ce que montre le navigateur.
    <label className="flex min-h-16 cursor-pointer items-start gap-3 rounded-[20px_20px_20px_6px] border-2 border-marine-900/20 bg-white p-4 transition-colors hover:border-marine-900/40 has-[:checked]:border-marine-900 has-[:checked]:bg-ciel-100">
      <input type="radio" id={value === "NEW_MEMBER" ? "kind" : undefined} name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="mt-0.5 h-5 w-5 shrink-0 accent-marine-900" />
      <span><strong className="block text-[16px] font-bold text-marine-950">{title}</strong><span className="mt-1 block text-[14px] leading-snug text-marine-800">{text}</span></span>
    </label>
  );

  return (
    <form action={action} onSubmit={keepValues(action)} aria-busy={pending} autoComplete="off" className="flex flex-col gap-10 rounded-[32px_32px_8px_32px] bg-white p-5 shadow-pose sm:p-8">
      <p className="text-[15px] text-marine-700">Les champs marqués d’un astérisque (*) sont obligatoires.</p>

      <fieldset className="space-y-3" aria-describedby={field("kind") ? "kind-error" : undefined}>
        <legend className="mb-3 text-[22px] font-extrabold leading-tight text-marine-950">Quel est votre parcours&nbsp;?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {kindOption("NEW_MEMBER", "Nouvelle adhésion", "La personne ne possède pas de rattachement CV-AV antérieur.")}
          {kindOption("TRANSFER", "Changement de paroisse", "La personne est déjà membre d’une autre paroisse.")}
        </div>
        {field("kind") && <p id="kind-error" className={errorTextClass}>{field("kind")}</p>}
      </fieldset>

      <section className="space-y-5">
        <SectionTitle>Identité du demandeur</SectionTitle>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="firstName" label="Prénom(s) *" error={field("firstName")}><input id="firstName" name="firstName" defaultValue={values.firstName} required autoComplete="given-name" maxLength={80} className={fieldClass(Boolean(field("firstName")))} {...describe("firstName")} /></Field>
          <Field id="lastName" label="Nom *" error={field("lastName")}><input id="lastName" name="lastName" defaultValue={values.lastName} required autoComplete="family-name" maxLength={80} className={fieldClass(Boolean(field("lastName")))} {...describe("lastName")} /></Field>
          <Field id="birthDate" label="Date de naissance *" error={field("birthDate")}><input id="birthDate" name="birthDate" type="date" required max={today} value={birthDate} onChange={(event) => setBirthDate(event.target.value)} className={fieldClass(Boolean(field("birthDate")))} {...describe("birthDate")} /></Field>
          <Field id="sex" label="Sexe *" error={field("sex")}><select id="sex" name="sex" required defaultValue={values.sex ?? ""} className={fieldClass(Boolean(field("sex")))} {...describe("sex")}><option value="" disabled>Choisir</option><option value="F">Féminin</option><option value="M">Masculin</option></select></Field>
          <Field id="phone" label="Téléphone de contact *" error={field("phone")}><input id="phone" name="phone" type="tel" defaultValue={values.phone} required autoComplete="tel" maxLength={24} placeholder="+225 07 00 00 00 00" className={fieldClass(Boolean(field("phone")))} {...describe("phone")} /></Field>
          <Field id="email" label="E-mail (facultatif)" error={field("email")}><input id="email" name="email" type="email" defaultValue={values.email} autoComplete="email" maxLength={160} className={fieldClass(Boolean(field("email")))} {...describe("email")} /></Field>
        </div>
      </section>

      {minor && (
        <section className="space-y-5 rounded-[24px_24px_24px_8px] bg-ciel-100 p-4 sm:p-6">
          <div>
            <h2 className="text-[22px] font-extrabold leading-tight text-marine-950">Parent ou représentant légal</h2>
            <p className="mt-1 text-[15px] leading-snug text-marine-800">Ces coordonnées sont requises pour un demandeur de moins de 18 ans.</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="guardianFirstName" label="Prénom(s) *" error={field("guardianFirstName")}><input id="guardianFirstName" name="guardianFirstName" defaultValue={values.guardianFirstName} required maxLength={80} className={fieldClass(Boolean(field("guardianFirstName")))} {...describe("guardianFirstName")} /></Field>
            <Field id="guardianLastName" label="Nom *" error={field("guardianLastName")}><input id="guardianLastName" name="guardianLastName" defaultValue={values.guardianLastName} required maxLength={80} className={fieldClass(Boolean(field("guardianLastName")))} {...describe("guardianLastName")} /></Field>
            <Field id="guardianPhone" label="Téléphone *" error={field("guardianPhone")}><input id="guardianPhone" name="guardianPhone" type="tel" defaultValue={values.guardianPhone} required maxLength={24} className={fieldClass(Boolean(field("guardianPhone")))} {...describe("guardianPhone")} /></Field>
            <Field id="guardianRelationship" label="Lien avec le jeune *" error={field("guardianRelationship")}><select id="guardianRelationship" name="guardianRelationship" required defaultValue={values.guardianRelationship ?? ""} className={fieldClass(Boolean(field("guardianRelationship")))} {...describe("guardianRelationship")}><option value="" disabled>Choisir</option>{guardianRelationships.map((label) => <option key={label}>{label}</option>)}</select></Field>
            <Field id="guardianEmail" label="E-mail du représentant (facultatif)" error={field("guardianEmail")} className="sm:col-span-2"><input id="guardianEmail" name="guardianEmail" type="email" defaultValue={values.guardianEmail} maxLength={160} className={fieldClass(Boolean(field("guardianEmail")))} {...describe("guardianEmail")} /></Field>
          </div>
        </section>
      )}

      <section className="space-y-5">
        <SectionTitle>Rattachement CV-AV</SectionTitle>
        <noscript><style>{"[data-doyenne]{display:none}"}</style></noscript>
        {transfer && <>
          <ParishChoice name="originParishId" deaneryLabelText="Doyenné de provenance" label={labels.originParishId!} deaneries={deaneries} initial={values.originParishId} error={field("originParishId")} aria={describe("originParishId")} />
          <Field id="originMemberNumber" label="Matricule actuel (si vous le connaissez)" error={field("originMemberNumber")}><input id="originMemberNumber" name="originMemberNumber" defaultValue={values.originMemberNumber} maxLength={40} placeholder="Ex. CVAV-2026-000123" className={fieldClass(Boolean(field("originMemberNumber")))} {...describe("originMemberNumber")} /></Field>
        </>}
        <ParishChoice name="requestedParishId" deaneryLabelText={transfer ? "Doyenné de destination" : "Doyenné"} label={labels.requestedParishId!} deaneries={deaneries} initial={values.requestedParishId ?? parishId} initialDeanery={deaneryId} error={field("requestedParishId")} aria={describe("requestedParishId")} />
      </section>

      <div className="hidden" aria-hidden="true"><label htmlFor="website">Site web</label><input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>

      <div>
        <label className={`flex cursor-pointer items-start gap-3 rounded-[20px_20px_20px_6px] border-2 p-4 text-[15px] leading-relaxed text-marine-800 ${field("consent") ? "border-laterite-700" : "border-marine-900/20"}`}>
          <input id="consent" className={checkboxClass} type="checkbox" name="consent" defaultChecked={values.consent} required {...describe("consent")} />
          <span>Je confirme l’exactitude des informations et autorise leur utilisation pour examiner cette demande d’adhésion ou de changement de paroisse. Elles ne seront pas publiées dans l’annuaire. *</span>
        </label>
        {field("consent") && <p id="consent-error" className={errorTextClass}>{field("consent")}</p>}
      </div>

      <Turnstile siteKey={turnstileSiteKey} attempt={state} />

      {(state.error || errorEntries.length > 0) && (
        <div role="alert" className="rounded-[20px_20px_20px_6px] bg-sable-100 p-4 sm:p-5">
          <p className="flex items-start gap-3 font-bold text-marine-950"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-laterite-700 text-sable-50" aria-hidden="true">!</span>{state.error ?? "La demande n’a pas été envoyée. Corrigez les points suivants :"}</p>
          {errorEntries.length > 0 && (
            <ul className="mt-2 grid gap-1 text-[15px]">
              {errorEntries.map(({ name, message }) => (
                <li key={name}>
                  {labels[name] ? <a href={`#${name}`} className="inline-flex min-h-11 items-center font-semibold text-marine-900 underline decoration-laterite-700 decoration-2 underline-offset-4">{labels[name]} : {message}</a> : message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-col gap-4 border-t-2 border-marine-900 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-md text-[14px] leading-relaxed text-marine-700">La transmission ne vaut pas approbation. Un contrôle complémentaire peut être requis en cas de doublon ou de changement de paroisse non confirmé.</p>
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Transmission…" : "Envoyer la demande"}
          <span className={buttonDotClass}>{pending ? <SpinnerIcon /> : <ArrowIcon />}</span>
        </button>
      </div>
    </form>
  );
}
