"use client";

import "./(public)/portail.css";
import { toolButtonClass } from "@/components/portal/form-styles";
import { StatusPage } from "@/components/portal/StatusPage";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <StatusPage alert title="Cette page n’a pas pu s’afficher" action={<button type="button" onClick={reset} className={toolButtonClass}>Réessayer</button>}><p>L’erreur est notée. Réessayez dans un instant.</p></StatusPage>;
}
