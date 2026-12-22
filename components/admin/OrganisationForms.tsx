"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { createDeaneryAction, createParishAction, updateDeaneryAction, updateParishAction, type OrganisationFormState } from "@/app/admin/organisation/actions";
import { keepValues } from "@/components/admin/submit";
import { Notice } from "@/components/admin/AdminUi";
import { errorTextClass, fieldClass, labelClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";

const idle: OrganisationFormState = { status: "idle" };
const NEW_TOWN = "nouvelle";

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} className={errorTextClass}>{message}</p> : null;
}

function Outcome({ state }: { state: OrganisationFormState }) {
  return state.message && state.status !== "idle" ? <Notice tone={state.status} className="mb-5">{state.message}</Notice> : null;
}

function Buttons({ pending, label, closeHref, done }: { pending: boolean; label: string; closeHref: Route; done: boolean }) {
  return <div className="mt-6 flex flex-col gap-2 sm:flex-row"><button disabled={pending} className={toolButtonClass}>{pending ? "Enregistrement…" : label}</button><Link href={closeHref} className={secondaryButtonClass}>{done ? "Fermer" : "Annuler"}</Link></div>;
}

/** Un ajout réussi vide le formulaire pour le suivant ; une correction garde les valeurs affichées. */
function useReset(state: OrganisationFormState, isNew: boolean, after?: () => void) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status !== "success" || !isNew) return;
    ref.current?.reset();
    after?.();
    // `after` ne dépend que de setters stables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, isNew]);
  return ref;
}

export function DeaneryForm({ deanery, closeHref }: { deanery?: { id: string; name: string }; closeHref: Route }) {
  const [state, action, pending] = useActionState(deanery ? updateDeaneryAction : createDeaneryAction, idle);
  const formRef = useReset(state, !deanery);
  const error = state.fieldErrors?.name;
  return (
    <form ref={formRef} action={action} onSubmit={keepValues(action)}>
      <Outcome state={state} />
      {deanery && <input type="hidden" name="id" value={deanery.id} />}
      <div className="max-w-xl">
        <label htmlFor="doyenne-nom" className={labelClass}>Nom du doyenné</label>
        <input id="doyenne-nom" name="name" required maxLength={120} autoComplete="off" autoFocus defaultValue={deanery?.name} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? "doyenne-nom-erreur" : "doyenne-nom-aide"} className={fieldClass(Boolean(error))} />
        <p id="doyenne-nom-aide" className="mt-2 text-[14px] leading-snug">Sans le mot « Doyenné », ajouté automatiquement.</p>
        <FieldError id="doyenne-nom-erreur" message={error} />
      </div>
      <Buttons pending={pending} label={deanery ? "Enregistrer le nom" : "Ajouter le doyenné"} closeHref={closeHref} done={state.status === "success"} />
    </form>
  );
}

export function ParishForm({ parish, doyenneId, deaneries, towns, closeHref }: {
  parish?: { id: string; name: string; doyenneId: string; villeId: string; address: string | null };
  /** Doyenné choisi d'avance pour un ajout. */
  doyenneId?: string;
  deaneries: { id: string; name: string }[];
  towns: { id: string; name: string }[];
  closeHref: Route;
}) {
  const [state, action, pending] = useActionState(parish ? updateParishAction : createParishAction, idle);
  const [town, setTown] = useState(parish?.villeId ?? "");
  const formRef = useReset(state, !parish, () => setTown(""));
  const errors = state.fieldErrors ?? {};
  const aria = (name: string) => ({ "aria-invalid": Boolean(errors[name]) || undefined, "aria-describedby": errors[name] ? `paroisse-${name}-erreur` : undefined });
  const townError = errors.villeId ?? errors.villeName;

  return (
    <form ref={formRef} action={action} onSubmit={keepValues(action)}>
      <Outcome state={state} />
      {parish && <input type="hidden" name="id" value={parish.id} />}
      <div className="grid gap-5 md:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor="paroisse-nom" className={labelClass}>Nom de la paroisse</label>
          <input id="paroisse-nom" name="name" required maxLength={120} autoComplete="off" autoFocus defaultValue={parish?.name} {...aria("name")} className={fieldClass(Boolean(errors.name))} />
          <FieldError id="paroisse-name-erreur" message={errors.name} />
        </div>
        <div className="min-w-0">
          <label htmlFor="paroisse-doyenne" className={labelClass}>Doyenné</label>
          <select id="paroisse-doyenne" name="doyenneId" required defaultValue={parish?.doyenneId ?? doyenneId ?? ""} {...aria("doyenneId")} className={fieldClass(Boolean(errors.doyenneId))}>
            <option value="" disabled>Choisir un doyenné</option>
            {deaneries.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <FieldError id="paroisse-doyenneId-erreur" message={errors.doyenneId} />
        </div>
        <div className="min-w-0">
          <label htmlFor="paroisse-ville" className={labelClass}>Ville ou village</label>
          <input type="hidden" name="villeId" value={town === NEW_TOWN ? "" : town} />
          <select id="paroisse-ville" required value={town} onChange={(event) => setTown(event.target.value)} aria-invalid={Boolean(townError) || undefined} aria-describedby={townError ? "paroisse-ville-erreur" : undefined} className={fieldClass(Boolean(townError))}>
            <option value="" disabled>Choisir une ville</option>
            <option value={NEW_TOWN}>Ajouter une ville absente de la liste</option>
            {towns.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <FieldError id="paroisse-ville-erreur" message={townError} />
        </div>
        <div className="min-w-0">
          <label htmlFor="paroisse-adresse" className={labelClass}>Adresse <span className="font-normal">(facultatif)</span></label>
          <input id="paroisse-adresse" name="address" maxLength={180} autoComplete="off" defaultValue={parish?.address ?? ""} placeholder="Quartier, repère" {...aria("address")} className={fieldClass(Boolean(errors.address))} />
          <FieldError id="paroisse-address-erreur" message={errors.address} />
        </div>
        {town === NEW_TOWN && <>
          <div className="min-w-0">
            <label htmlFor="paroisse-nouvelle-ville" className={labelClass}>Nom de la nouvelle ville</label>
            <input id="paroisse-nouvelle-ville" name="villeName" required maxLength={80} autoComplete="off" className={fieldClass(Boolean(errors.villeName))} />
          </div>
          <div className="min-w-0">
            <label htmlFor="paroisse-region" className={labelClass}>Région <span className="font-normal">(facultatif)</span></label>
            <input id="paroisse-region" name="region" maxLength={80} autoComplete="off" {...aria("region")} className={fieldClass(Boolean(errors.region))} />
            <FieldError id="paroisse-region-erreur" message={errors.region} />
          </div>
        </>}
      </div>
      {!parish && <p className="mt-4 text-[15px] leading-6">Sa section CV-AV est créée en même temps.</p>}
      {parish && <p className="mt-4 text-[15px] leading-6">Pour rattacher la paroisse à un autre doyenné, choisissez-le dans la liste : ses membres et ses équipes la suivent.</p>}
      <Buttons pending={pending} label={parish ? "Enregistrer la paroisse" : "Ajouter la paroisse"} closeHref={closeHref} done={state.status === "success"} />
    </form>
  );
}
