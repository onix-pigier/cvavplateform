"use client";

import { useEffect, useRef } from "react";
import type { ReviewState } from "@/app/admin/pre-inscriptions/actions";
import type { BadgeTone } from "@/components/dashboard/StatusBadge";
import { CopyButton } from "@/components/registration/CopyButton";

export type Outcome = NonNullable<ReviewState["success"]>;

/** Libellé, pastille et rappel affichés une fois la décision enregistrée. */
export function describeOutcome(outcome: Outcome): { badge: string; tone: BadgeTone; title: string; isRefusal: boolean; detail?: string } {
  if (outcome.temporaryPassword) return { badge: "Compte créé", tone: "positive", title: `Compte créé · matricule : ${outcome.username}`, isRefusal: false };
  if (outcome.arbitrationResolution === "LINK_EXISTING") return { badge: "Rattachée", tone: "positive", title: `Rattachée à la fiche existante · compte conservé : ${outcome.username}`, isRefusal: false };
  if (outcome.arbitrationResolution === "FALSE_POSITIVE") return { badge: "Compte créé", tone: "positive", title: `Ce n’était pas un doublon · nouveau compte créé : ${outcome.username}`, isRefusal: false };
  if (outcome.arbitrationResolution === "REJECTED") return { badge: "Refusée", tone: "danger", title: `Demande ${outcome.reference} refusée.`, isRefusal: true };
  if (outcome.proposalSubmitted) return { badge: "Proposition transmise", tone: "info", title: `Proposition transmise · ${outcome.reference}`, isRefusal: false, detail: "La paroisse validera ou refusera. Aucun compte n’a encore été créé." };
  if (outcome.proposalRejected) return { badge: "Proposition refusée", tone: "neutral", title: `Proposition refusée · la demande ${outcome.reference} reste à traiter.`, isRefusal: true, detail: "Actualisez la page pour reprendre la demande." };
  if (outcome.username) return { badge: "Changement validé", tone: "positive", title: `Changement validé · compte conservé : ${outcome.username}`, isRefusal: false };
  return { badge: "Refusée", tone: "danger", title: `Demande ${outcome.reference} refusée.`, isRefusal: true };
}

/** Résultat d'une décision : remplace le formulaire, garde le secret temporaire visible. */
export function DecisionOutcome({ personName, outcome, note }: { personName: string; outcome: Outcome; note: string }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const summary = describeOutcome(outcome);
  // Le formulaire (et le bouton qui avait le focus) disparaît : le focus suit le résultat.
  useEffect(() => { panelRef.current?.focus(); }, []);
  return <div ref={panelRef} tabIndex={-1} role="status" className="rounded-2xl bg-ciel-100 p-4 focus:outline-none sm:p-5">
    <strong className="block break-words text-[17px] font-bold text-marine-950">{summary.title}</strong>
    {outcome.temporaryPassword && <>
      <p className="mt-4 text-[15px]">Mot de passe temporaire</p>
      <div className="mt-1 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
        <code className="max-w-full select-all break-all rounded-xl bg-white px-3 py-2 font-mono text-[17px] font-semibold text-marine-950">{outcome.temporaryPassword}</code>
        <CopyButton text={outcome.temporaryPassword} label="Copier le mot de passe" />
      </div>
      <p className="mt-4 max-w-prose text-[15px] leading-6">Transmettez-le maintenant à {personName}, en main propre ou par message direct. <span className="font-semibold text-marine-950">Il ne sera plus affiché une fois cette page quittée.</span> La personne le changera à sa première connexion.</p>
    </>}
    {summary.isRefusal && note && <p className="mt-2 max-w-prose break-words text-[15px] leading-6">Motif : {note}</p>}
    {summary.detail && <p className="mt-2 max-w-prose text-[15px] leading-6">{summary.detail}</p>}
  </div>;
}
