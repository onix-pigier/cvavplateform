"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { Notice } from "@/components/admin/AdminUi";
import { dangerButtonClass, fieldClass, labelClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";

const AnnounceContext = createContext<(message: string) => void>(() => {});

/** La confirmation vit au-dessus de la liste : la demande décidée la quitte au rechargement et emportait son message. */
export function DecisionNotices({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (message) box.current?.scrollIntoView({ block: "center" }); }, [message]);
  return <AnnounceContext.Provider value={setMessage}>
    <div ref={box}>{message && <Notice tone="success" className="mb-4">{message}</Notice>}</div>
    {children}
  </AnnounceContext.Provider>;
}

export function RequestDecisionActions({ requestId, status, requiredValidationLevel, roleCode }: { requestId: string; status: string; requiredValidationLevel: string; roleCode: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [error, setError] = useState("");
  const announce = useContext(AnnounceContext);
  const nextLevel = status === "PENDING" ? "PAROISSE"
    : status === "SECTION_APPROVED" && ["DOYENNE", "DIOCESE"].includes(requiredValidationLevel) ? "DOYENNE"
    : status === "DOYENNE_APPROVED" && requiredValidationLevel === "DIOCESE" ? "DIOCESE"
    : null;
  const expectedRole = nextLevel === "PAROISSE" ? "ADMIN_PAROISSE"
    : nextLevel === "DOYENNE" ? "ADMIN_DOYENNE"
    : nextLevel === "DIOCESE" ? "SUPER_ADMIN"
    : null;
  const canDecide = Boolean(nextLevel && roleCode === expectedRole);
  const canOverride = Boolean(nextLevel && roleCode === "SUPER_ADMIN" && expectedRole !== "SUPER_ADMIN");
  if (!canDecide && !canOverride) return null;

  async function decide(action: "approve" | "reject" | "override") {
    if (busy) return;
    setBusy(true);
    setError("");
    announce("");
    try {
      const response = await fetch(`/api/requests/${encodeURIComponent(requestId)}/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        ...(action === "reject" ? { body: JSON.stringify({ reason: reason.trim() }) } : action === "override" ? { body: JSON.stringify({ reason: overrideReason.trim() }) } : {}),
      });
      const payload = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(payload.error?.message ?? "La décision n’a pas pu être enregistrée.");
      announce(action === "approve" ? nextLevel === requiredValidationLevel ? "Demande validée." : "Demande validée et transmise." : action === "reject" ? "Demande refusée." : "Demande validée à la place de la personne absente.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de contacter le serveur. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  const level = nextLevel === "PAROISSE" ? "de la paroisse" : nextLevel === "DOYENNE" ? "du doyenné" : "du diocèse";
  const summary = "cursor-pointer list-none [&::-webkit-details-marker]:hidden";
  return <div className="mt-4 grid gap-3">
    <div className="flex flex-wrap items-start gap-2">
      {canDecide && <button type="button" disabled={busy} onClick={() => decide("approve")} className={toolButtonClass}>{busy ? "Envoi…" : nextLevel === requiredValidationLevel ? "Valider la demande" : "Valider et transmettre"}</button>}
      {canDecide && <details className="group open:w-full"><summary className={`${dangerButtonClass} ${summary}`}><AdminIcon name="chevron" className="h-5 w-5 transition-transform group-open:rotate-180" />Refuser</summary><form className="mt-3 max-w-xl" onSubmit={(event) => { event.preventDefault(); if (reason.trim().length >= 3) void decide("reject"); }}><label className={labelClass}>Motif du refus<textarea required minLength={3} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} className={`${fieldClass()} min-h-24 font-normal`} /></label><button disabled={busy || reason.trim().length < 3} className={`mt-3 ${dangerButtonClass}`}>Confirmer le refus</button></form></details>}
      {canOverride && <details className="group open:w-full"><summary className={`${secondaryButtonClass} ${summary}`}><AdminIcon name="chevron" className="h-5 w-5 transition-transform group-open:rotate-180" />Valider à la place {level}</summary><form className="mt-3 max-w-xl" onSubmit={(event) => { event.preventDefault(); if (overrideReason.trim().length >= 10) void decide("override"); }}><p className="text-[15px] leading-6">Seulement après 72 heures d’attente, et si personne ne peut décider à cette étape. Le motif reste dans le journal.</p><label className={`mt-3 ${labelClass}`}>Motif<textarea required minLength={10} maxLength={1000} value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} className={`${fieldClass()} min-h-24 font-normal`} /></label><button disabled={busy || overrideReason.trim().length < 10} className={`mt-3 ${toolButtonClass}`}>Confirmer la validation</button></form></details>}
    </div>
    {error && <Notice tone="error">{error}</Notice>}
  </div>;
}
