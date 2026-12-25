"use client";

import { useActionState, useEffect, useRef } from "react";
import { deletePhoto, savePhoto, type PhotoState } from "@/app/espace/profil/actions";
import { usePhotoChoice } from "@/components/account/usePhotoChoice";
import { Notice } from "@/components/admin/AdminUi";
import { checkboxClass, dangerButtonClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";

type Props = {
  hasPhoto: boolean;
  minor: boolean;
  /** Absent : la personne agit sur sa propre fiche. */
  member?: { personId: string; role: string; scopeId: string };
};

export function PhotoForm({ hasPhoto, minor, member }: Props) {
  const [saved, save, saving] = useActionState(savePhoto, {} as PhotoState);
  const [removed, remove, removing] = useActionState(deletePhoto, {} as PhotoState);
  const choice = usePhotoChoice({ id: "photo-fichier", square: true, label: "Choisir une photo" });
  const clear = useRef(choice.clear);
  // Envoi réussi : l'aperçu laisse la place à la photo enregistrée.
  useEffect(() => { if (saved.done) clear.current(); }, [saved]);

  const hidden = member && <><input type="hidden" name="personId" value={member.personId} /><input type="hidden" name="role" value={member.role} /><input type="hidden" name="scopeId" value={member.scopeId} /></>;
  const locked = minor && !member;
  const error = choice.error ?? saved.error ?? removed.error;

  return (
    <div className="grid gap-4">
      {locked
        ? <Notice>Avant 18 ans, la photo est ajoutée par la paroisse, avec l’accord écrit d’un parent ou du responsable légal. Parlez-en à votre responsable.</Notice>
        : <form action={(data) => save(choice.attach(data))} className="grid gap-4">
          {hidden}
          {choice.field}
          {choice.url && <>
            {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local, avant l'envoi */}
            <img src={choice.url} alt="Aperçu de la photo choisie" width={160} height={160} className="h-40 w-40 rounded-[28px_28px_28px_8px] object-cover shadow-pose" />
            {member && <label className="flex max-w-xl items-start gap-3 text-[15px] leading-6 text-marine-950"><input type="checkbox" name="consent" required className={checkboxClass} />{minor ? "J’ai l’accord écrit du parent ou du responsable légal pour cette photo." : "La personne est d’accord pour que cette photo soit ajoutée à sa fiche."}</label>}
          </>}
          <div className="flex flex-wrap gap-2">
            {choice.url && <button disabled={saving} className={toolButtonClass}>{saving ? "Envoi…" : "Enregistrer la photo"}</button>}
            <button type="button" onClick={choice.open} className={choice.url ? secondaryButtonClass : toolButtonClass}>{choice.url || hasPhoto ? "Choisir une autre photo" : "Ajouter une photo"}</button>
          </div>
        </form>}
      {hasPhoto && !choice.url && <form action={remove}>{hidden}<button disabled={removing} className={dangerButtonClass}>{removing ? "Suppression…" : "Supprimer la photo"}</button></form>}
      {error && <Notice tone="error">{error}</Notice>}
      {!error && saved.done && !choice.url && hasPhoto && <Notice tone="success">La photo est enregistrée.</Notice>}
      {!error && removed.done && !hasPhoto && !choice.url && <Notice tone="success">La photo est supprimée.</Notice>}
      <p className="text-[14px] leading-6 text-marine-700">Cette photo n’est jamais publiée. Seuls {member ? "la personne" : "vous"} et les responsables qui gèrent {member ? "sa" : "votre"} fiche la voient.</p>
    </div>
  );
}
