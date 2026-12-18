"use client";

import { useEffect, useRef } from "react";
import type { ReviewState } from "@/app/admin/pre-inscriptions/actions";
import type { BadgeTone } from "@/components/dashboard/StatusBadge";
import { CopyButton } from "@/components/registration/CopyButton";

export type Outcome = NonNullable<ReviewState["success"]>;

/** Libellé, pastille et rappel affichés une fois la décision enregistrée. */
export function describeOutcome(outcome: Outcome): { badge: string; tone: BadgeTone; title: string; isRefusal: boolean; detail?: string } {
  if (outcome.temporaryPassword) return { badge: "Compte créé", tone: "positive", title: `Compte créé · matricule : ${outcome.username}`, isRefusal: false };
  if (outcome.arbitrationResolution === "LINK_EXISTING") return { badge: "Rattachée", tone: "positive", title: `Arbitrage confirmé : personne rattachée · compte conservé : ${outcome.username}`, isRefusal: false };
  if (outcome.arbitrationResolution === "FALSE_POSITIVE") return { badge: "Compte créé", tone: "positive", title: `Faux positif confirmé · nouveau compte créé : ${outcome.username}`, isRefusal: false };
  if (outcome.arbitrationResolution === "REJECTED") return { badge: "Refusée", tone: "danger", title: `Arbitrage rejeté · ${outcome.reference}`, isRefusal: true };
  if (outcome.proposalSubmitted) return { badge: "Proposition transmise", tone: "info", title: `Proposition transmise · ${outcome.reference}`, isRefusal: false, detail: "L’administration paroissiale validera ou refusera le rattachement. Aucun compte n’a encore été créé." };
  if (outcome.proposalRejected) return { badge: "Proposition refusée", tone: "neutral", title: `Proposition refusée · la demande ${outcome.reference} reste à traiter.`, isRefusal: true, detail: "Actualisez la page pour reprendre la demande." };
  if (outcome.username) return { badge: "Mutation validée", tone: "positive", title: `Mutation approuvée · compte conservé : ${outcome.username}`, isRefusal: false };
  return { badge: "Refusée", tone: "danger", title: `Demande ${outcome.reference} refusée.`, isRefusal: true };
}

/** Résultat d'une décision : remplace le formulaire, garde le secret temporaire visible. */
export function DecisionOutcome({ personName, outcome, note }: { personName: string; outcome: Outcome; note: string }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const summary = describeOutcome(outcome);
  // Le formulaire (et le bouton qui avait le focus) disparaît : le focus suit le résultat.
  useEffect(() => { panelRef.current?.focus(); }, []);
  return <div ref={panelRef} tabIndex={-1} role="status" className="mt-6 rounded-card border border-outline-variant bg-surface-container-low p-3.5 focus:outline-none sm:p-5">
    <strong className="block break-words font-title-md text-title-md text-primary">{summary.title}</strong>
    {outcome.temporaryPassword && <>
      <p className="mt-4 text-xs font-semibold text-on-surface-variant">Mot de passe temporaire</p>
      <div className="mt-1 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
        <code className="max-w-full select-all break-all rounded-xl bg-surface-container-lowest px-2.5 py-2 font-mono text-base text-primary ring-1 ring-inset ring-outline-variant sm:px-3 sm:text-lg sm:tracking-wide">{outcome.temporaryPassword}</code>
        <CopyButton text={outcome.temporaryPassword} label="Copier le mot de passe" />
      </div>
      <p className="mt-4 max-w-prose text-sm leading-6 text-on-surface">Transmettez-le maintenant à {personName}, en main propre ou par un canal sûr. <span className="font-semibold">Il ne sera plus affiché après actualisation ou fermeture de cette page.</span> La personne devra le changer à sa première connexion.</p>
    </>}
    {summary.isRefusal && note && <p className="mt-2 max-w-prose break-words text-sm leading-6"><span className="text-on-surface-variant">Motif : </span>{note}</p>}
    {summary.detail && <p className="mt-2 max-w-prose text-sm leading-6 text-on-surface-variant">{summary.detail}</p>}
  </div>;
}
