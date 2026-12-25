"use client";

import { useEffect, useRef, useState } from "react";

type TurnstileApi = { render: (box: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void };
declare global { interface Window { turnstile?: TurnstileApi } }

/** Nom du champ caché que Cloudflare ajoute au formulaire. */
export const TURNSTILE_FIELD = "cf-turnstile-response";

let loading: Promise<TurnstileApi> | undefined;
function loadTurnstile() {
  return loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => { loading = undefined; script.remove(); reject(new Error("turnstile")); };
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => window.turnstile ? resolve(window.turnstile) : fail();
    script.onerror = fail;
    document.head.append(script);
  });
}

/** Contrôle anti-robot. Un jeton ne sert qu'une fois : changer `attempt` après chaque envoi en demande un nouveau. */
export function Turnstile({ siteKey, attempt }: { siteKey?: string; attempt: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState(false);

  // Rien n'est demandé à Cloudflare tant que le visiteur n'approche pas du formulaire.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) setNear(true); }, { rootMargin: "600px" });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near || !siteKey) return;
    let id: string | undefined;
    let gone = false;
    loadTurnstile().then((api) => {
      if (gone || !box.current) return;
      setFailed(false);
      id = api.render(box.current, { sitekey: siteKey, language: "fr", theme: "light", size: "flexible" });
    }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; if (id) window.turnstile?.remove(id); };
  }, [near, siteKey, attempt]);

  return (
    <div>
      <div ref={box} className="min-h-[65px]" />
      {(failed || !siteKey) && <p role="alert" className="text-[15px] text-marine-950">La vérification anti-robot n’a pas pu se charger. Vérifiez votre connexion, puis rechargez la page.</p>}
      <noscript><p className="text-[15px] text-marine-950">Activez JavaScript pour envoyer ce formulaire : la vérification anti-robot en a besoin.</p></noscript>
    </div>
  );
}
