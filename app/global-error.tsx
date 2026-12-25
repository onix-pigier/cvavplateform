"use client";

import "./globals.css";
import "./(public)/portail.css";
import { toolButtonClass } from "@/components/portal/form-styles";
import { StatusPage } from "@/components/portal/StatusPage";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <html lang="fr"><body><StatusPage alert title="Service momentanément indisponible" action={<button type="button" onClick={reset} className={toolButtonClass}>Réessayer</button>}><p>Réessayez dans un instant.</p></StatusPage></body></html>;
}
