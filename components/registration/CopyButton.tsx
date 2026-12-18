"use client";

import { useEffect, useRef, useState } from "react";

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
    <button type="button" onClick={copy} className="min-h-11 rounded-full border border-outline px-5 text-sm font-semibold text-primary hover:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">{label}</button>
    <span aria-live="polite" className={`text-sm font-medium ${feedback === "failed" ? "text-error" : "text-on-surface"}`}>
      {feedback === "copied" ? "Copié" : feedback === "failed" ? "Copie impossible : sélectionnez la valeur pour la copier." : ""}
    </span>
  </span>;
}
