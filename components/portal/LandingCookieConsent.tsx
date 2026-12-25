"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { secondaryButtonClass, textLinkClass, toolButtonClass } from "./form-styles";

const STORAGE_KEY = "cvav-cookie-preferences-v1";

type ConsentChoice = { essential: true; audience: false; savedAt: string };

/** Bandeau de confidentialité : proposé sur l'accueil, rouvert partout par le lien du pied de page. */
export function LandingCookieConsent() {
  const onHome = usePathname() === "/";
  const [choice, setChoice] = useState<ConsentChoice | null | undefined>(undefined);
  const [customizing, setCustomizing] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      setChoice(stored ? (JSON.parse(stored) as ConsentChoice) : null);
    } catch {
      setChoice(null);
    }
    const openSettings = () => setCustomizing(true);
    window.addEventListener("cvav:open-cookie-settings", openSettings);
    return () => window.removeEventListener("cvav:open-cookie-settings", openSettings);
  }, []);

  function save() {
    const nextChoice: ConsentChoice = { essential: true, audience: false, savedAt: new Date().toISOString() };
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextChoice)); } catch { /* Stockage bloqué : la page reste utilisable. */ }
    setChoice(nextChoice);
    setCustomizing(false);
  }

  if (!customizing && (choice !== null || !onHome)) return null;

  return (
    <aside className="portail fixed inset-x-3 bottom-3 z-cookie mx-auto max-h-[calc(100dvh-1.5rem)] max-w-5xl overflow-y-auto rounded-[28px_28px_28px_8px] bg-sable-50 p-5 text-marine-900 shadow-pose ring-1 ring-marine-900/10 sm:inset-x-6 sm:bottom-6 sm:p-7" aria-label="Préférences de confidentialité">
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div>
          <p className="text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-marine-950">Votre vie privée compte.</p>
          <p className="mt-2 max-w-2xl text-[15px] leading-6">Le portail retient seulement ce choix sur votre appareil. Il n’utilise ni publicité ni mesure d’audience. <Link href="/legal/confidentialite" className={textLinkClass}>Lire la politique de confidentialité</Link></p>
        </div>
        <div className="flex flex-wrap gap-2 md:max-w-[26rem] md:justify-end">
          <button type="button" onClick={save} className={secondaryButtonClass}>Refuser l’optionnel</button>
          <button type="button" onClick={() => setCustomizing((value) => !value)} aria-expanded={customizing} className={secondaryButtonClass}>Options</button>
          <button type="button" onClick={save} className={toolButtonClass}>Continuer</button>
        </div>
      </div>
      {customizing && (
        <div className="mt-5 border-t border-marine-900/15 pt-5" aria-label="Options de stockage">
          <dl className="grid gap-5 text-[15px] leading-6 sm:grid-cols-2">
            <div><dt className="font-bold text-marine-950">Stockage nécessaire : toujours actif</dt><dd className="mt-1">Retient votre choix et fait fonctionner le site.</dd></div>
            <div><dt className="font-bold text-marine-950">Mesure d’audience : absente</dt><dd className="mt-1">Aucun outil de mesure n’est installé. Il n’y a rien à refuser.</dd></div>
          </dl>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setCustomizing(false)} className={secondaryButtonClass}>Fermer</button>
            <button type="button" onClick={save} className={toolButtonClass}>Enregistrer mon choix</button>
          </div>
        </div>
      )}
    </aside>
  );
}
