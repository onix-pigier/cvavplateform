"use client";

import { useEffect, useRef, useState } from "react";
import { secondaryButtonClass } from "@/components/portal/form-styles";

/**
 * Copie une valeur dans le presse-papiers. Le retour (« Copié » ou l'échec)
 * est un texte visible, annoncé par une région live placée hors du bouton.
 * Le bouton reste actif : copier est idempotent et permet de réessayer.
 */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [feedback, setFeedback] = useState<"copied" | "failed" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    setFeedback(null);
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("copied");
    } catch {
      setFeedback("failed");
    }
    timer.current = setTimeout(() => setFeedback(null), 4000);
  }

  return <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
    <button type="button" onClick={copy} className={secondaryButtonClass}>{label}</button>
    <span aria-live="polite" className={`text-[15px] font-semibold ${feedback === "failed" ? "text-laterite-700" : "text-marine-950"}`}>
      {feedback === "copied" ? "Copié" : feedback === "failed" ? "Copie impossible : sélectionnez la valeur pour la copier." : ""}
    </span>
  </span>;
}
