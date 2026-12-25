"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { deleteLeader, deletePublicPhoto, moveLeaderUp, saveLeader, savePublicInfo, savePublicPhoto, type PublicPageState } from "@/app/admin/page-publique/actions";
import { usePhotoChoice } from "@/components/account/usePhotoChoice";
import { Disclosure, Notice } from "@/components/admin/AdminUi";
import { keepValues } from "@/components/admin/submit";
import { initials } from "@/lib/portal/directory";
import { checkboxClass, dangerButtonClass, errorTextClass, fieldClass, labelClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";

/** Rôle en cours et lieu dont on écrit la page : rejoués, puis revérifiés, à chaque envoi. */
export type PublicPageTarget = { role: string; scopeId: string; placeType: string; placeId: string };
const idle: PublicPageState = {};

const Target = ({ target }: { target: PublicPageTarget }) => <>{Object.entries(target).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}</>;
const Outcome = ({ state }: { state: PublicPageState }) => state.error ? <Notice tone="error">{state.error}</Notice> : state.done ? <Notice tone="success">{state.done}</Notice> : null;

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: (props: { id: string; className: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  const describedBy = [hint && `${id}-aide`, error && `${id}-erreur`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={labelClass}>{label}</label>
      {children({ id, className: fieldClass(Boolean(error)), "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {hint && <p id={`${id}-aide`} className="mt-2 text-[14px] leading-snug">{hint}</p>}
      {error && <p id={`${id}-erreur`} className={errorTextClass}>{error}</p>}
    </div>
  );
}

export function PublicInfoForm({ target, values, withAddress }: { target: PublicPageTarget; values: { presentation: string | null; meetings: string | null; phone: string | null; email: string | null; address: string | null }; withAddress: boolean }) {
  const [state, action, pending] = useActionState(savePublicInfo, idle);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} onSubmit={keepValues(action)} className="grid gap-5">
      <Target target={target} />
      <Field id="page-presentation" label="Présentation" hint="Quelques phrases : le mouvement ici, ce que vous vivez ensemble." error={errors.presentation}>{(props) => <textarea {...props} name="presentation" rows={6} maxLength={1200} defaultValue={values.presentation ?? ""} />}</Field>
      <Field id="page-rencontres" label="Jours et heures des rencontres" error={errors.meetings}>{(props) => <textarea {...props} name="meetings" rows={2} maxLength={300} placeholder="Samedi, 15 h, salle paroissiale" defaultValue={values.meetings ?? ""} />}</Field>
      <div className="grid gap-5 md:grid-cols-2">
        <Field id="page-telephone" label="Téléphone public" hint="Visible par tous sur Internet." error={errors.phone}>{(props) => <input {...props} name="phone" type="tel" inputMode="tel" maxLength={24} autoComplete="off" defaultValue={values.phone ?? ""} />}</Field>
        <Field id="page-email" label="E-mail public" hint="Visible par tous sur Internet." error={errors.email}>{(props) => <input {...props} name="email" type="email" maxLength={160} autoComplete="off" defaultValue={values.email ?? ""} />}</Field>
        {withAddress && <Field id="page-adresse" label="Adresse" error={errors.address}>{(props) => <input {...props} name="address" maxLength={180} autoComplete="off" placeholder="Quartier, repère" defaultValue={values.address ?? ""} />}</Field>}
      </div>
      <p className="text-[15px] leading-6">Un champ vide n’apparaît pas sur le portail.</p>
      <Outcome state={state} />
      <div><button disabled={pending} className={toolButtonClass}>{pending ? "Publication…" : "Publier ces informations"}</button></div>
    </form>
  );
}

const Consent = ({ children }: { children: ReactNode }) => <label className="flex max-w-xl items-start gap-3 text-[15px] leading-6 text-marine-950"><input type="checkbox" name="consent" required className={checkboxClass} />{children}</label>;

/** Photo du lieu ou de l'équipe, en format large. */
export function PublicPhotoForm({ target, kind, src, alt }: { target: PublicPageTarget; kind: "cover" | "team"; src: string | null; alt: string }) {
  const [saved, save, saving] = useActionState(savePublicPhoto, idle);
  const [removed, remove, removing] = useActionState(deletePublicPhoto, idle);
  const choice = usePhotoChoice({ id: `photo-${kind}`, square: false, label: alt });
  const clear = useRef(choice.clear);
  useEffect(() => { if (saved.done) clear.current(); }, [saved]);
  const shown = choice.url ?? src;
  return (
    <div className="grid gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local, ou photo déjà réduite par le serveur */}
      {shown && <img src={shown} alt={choice.url ? "Aperçu de la photo choisie" : alt} className="forme-b max-h-80 w-full max-w-xl bg-sable-100 object-cover" />}
      <form action={(data) => save(choice.attach(data))} className="grid gap-4">
        <Target target={target} /><input type="hidden" name="kind" value={kind} />
        {choice.field}
        {choice.url && <Consent>Les personnes reconnaissables sont d’accord. Pour un mineur, j’ai l’accord écrit d’un parent ou du responsable légal.</Consent>}
        <div className="flex flex-wrap gap-2">
          {choice.url && <button disabled={saving} className={toolButtonClass}>{saving ? "Envoi…" : "Publier la photo"}</button>}
          <button type="button" onClick={choice.open} className={choice.url ? secondaryButtonClass : toolButtonClass}>{shown ? "Choisir une autre photo" : "Ajouter une photo"}</button>
          {choice.url && <button type="button" onClick={choice.clear} className={secondaryButtonClass}>Annuler</button>}
        </div>
      </form>
      {src && !choice.url && <form action={remove}><Target target={target} /><input type="hidden" name="kind" value={kind} /><button disabled={removing} className={dangerButtonClass}>{removing ? "Retrait…" : "Retirer la photo"}</button></form>}
      <Outcome state={choice.error ? { error: choice.error } : choice.url && !saved.error ? idle : saved.error || src ? saved : removed} />
    </div>
  );
}

export type Leader = { id: string; name: string; role: string; photo: string | null };

/** Sans `leader` : ajout, le formulaire se vide après chaque réussite. */
export function LeaderForm({ target, leader }: { target: PublicPageTarget; leader?: Leader }) {
  const [state, action, pending] = useActionState(saveLeader, idle);
  const id = `responsable-${leader?.id ?? "nouveau"}`;
  const choice = usePhotoChoice({ id: `${id}-photo`, square: true, label: leader ? `Photo de ${leader.name}` : "Photo de la personne" });
  const clear = useRef(choice.clear);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.done) { clear.current(); form.current?.reset(); } }, [state]);
  const send = (data: FormData) => action(choice.attach(data));
  const errors = state.fieldErrors ?? {};
  const shown = choice.url ?? leader?.photo;
  return (
    <form ref={form} action={send} onSubmit={keepValues(send)} className="grid gap-5">
      <Target target={target} />{leader && <input type="hidden" name="leaderId" value={leader.id} />}
      <div className="grid gap-5 md:grid-cols-2">
        <Field id={`${id}-nom`} label="Prénom et nom" error={errors.name}>{(props) => <input {...props} name="name" required maxLength={120} autoComplete="off" defaultValue={leader?.name} />}</Field>
        <Field id={`${id}-fonction`} label="Fonction" error={errors.role}>{(props) => <input {...props} name="function" required maxLength={80} autoComplete="off" placeholder="Président, trésorière, aumônier…" defaultValue={leader?.role} />}</Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {choice.field}
        {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local, ou photo déjà réduite par le serveur */}
        {shown && <img src={shown} alt={choice.url ? "Aperçu de la photo choisie" : `Photo de ${leader!.name}`} width={96} height={96} className="h-24 w-24 rounded-[24px_24px_24px_8px] object-cover" />}
        <button type="button" onClick={choice.open} className={secondaryButtonClass}>{shown ? "Changer la photo" : "Ajouter sa photo (facultatif)"}</button>
      </div>
      <Consent>Cette personne est majeure et accepte que son nom, sa fonction et sa photo soient visibles par tous sur Internet.</Consent>
      <Outcome state={choice.error ? { error: choice.error } : state} />
      <div><button disabled={pending} className={toolButtonClass}>{pending ? "Publication…" : leader ? "Publier les changements" : "Ajouter à l’équipe"}</button></div>
    </form>
  );
}

export function LeaderRow({ target, leader, first }: { target: PublicPageTarget; leader: Leader; first: boolean }) {
  const [moved, move, moving] = useActionState(moveLeaderUp, idle);
  const [removed, remove, removing] = useActionState(deleteLeader, idle);
  const hidden = <><Target target={target} /><input type="hidden" name="leaderId" value={leader.id} /></>;
  return (
    <li className="px-5 py-4 sm:px-7">
      <div className="flex items-center gap-4">
        {leader.photo
          // eslint-disable-next-line @next/next/no-img-element -- photo déjà réduite par le serveur
          ? <img src={leader.photo} alt="" width={64} height={64} className="h-16 w-16 shrink-0 rounded-[20px_20px_20px_6px] object-cover" />
          : <span aria-hidden="true" className="grid h-16 w-16 shrink-0 place-items-center rounded-[20px_20px_20px_6px] bg-ciel-200 text-[19px] font-bold text-marine-950">{initials(leader.name)}</span>}
        <div className="min-w-0"><h3 className="break-words text-[17px] font-bold leading-snug text-marine-950">{leader.name}</h3><p className="break-words text-[15px] leading-6">{leader.role}</p></div>
      </div>
      <div className="mt-3 grid gap-2">
        <div className="flex flex-wrap gap-2">
          {!first && <form action={move}>{hidden}<button disabled={moving} className={secondaryButtonClass}>Monter<span className="sr-only"> {leader.name}</span></button></form>}
          <form action={remove}>{hidden}<button disabled={removing} className={dangerButtonClass}>{removing ? "Retrait…" : "Retirer"}<span className="sr-only"> {leader.name}</span></button></form>
        </div>
        <Disclosure label={`Modifier ${leader.name}`}><LeaderForm target={target} leader={leader} /></Disclosure>
        {(moved.error || removed.error) && <Outcome state={{ error: moved.error ?? removed.error }} />}
      </div>
    </li>
  );
}
