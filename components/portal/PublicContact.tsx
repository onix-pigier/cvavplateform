"use client";

import { FormEvent, useState } from "react";
import { ArrowIcon, CheckIcon, SpinnerIcon } from "./PortalIcons";
import { Turnstile, TURNSTILE_FIELD } from "./Turnstile";
import { buttonDotClass, checkboxClass, fieldClass, labelClass, primaryButtonClass } from "./form-styles";

type ContactStatus = "idle" | "pending" | "success" | "error";

export function PublicContact({ turnstileSiteKey }: { turnstileSiteKey?: string }) {
  const [status, setStatus] = useState<ContactStatus>("idle");
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("pending");
    setServerMessage(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await fetch("/api/public/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName: form.get("fullName"),
          email: form.get("email"),
          phone: form.get("phone"),
          subject: form.get("subject"),
          message: form.get("message"),
          consent: form.get("consent") === "on",
          website: form.get("website"),
          turnstileToken: form.get(TURNSTILE_FIELD) ?? undefined,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        setServerMessage(body?.error?.message ?? null);
        throw new Error("contact_failed");
      }
      formElement.reset();
      setStatus("success");
    } catch {
      setStatus("error");
    }
    setAttempt((count) => count + 1);
  }

  const pending = status === "pending";

  return (
    // method="post" : si le JavaScript n'a pas chargé, le message ne part pas dans l'adresse de la page.
    <form method="post" onSubmit={submit} aria-busy={pending} className="grid gap-5 sm:grid-cols-2">
      <div>
        <label htmlFor="contact-name" className={labelClass}>Nom et prénom</label>
        <input id="contact-name" name="fullName" autoComplete="name" required minLength={2} maxLength={120} placeholder="Votre nom complet" className={fieldClass()} />
      </div>
      <div>
        <label htmlFor="contact-email" className={labelClass}>E-mail</label>
        <input id="contact-email" name="email" type="email" autoComplete="email" required maxLength={160} placeholder="vous@exemple.ci" className={fieldClass()} />
      </div>
      <div>
        <label htmlFor="contact-phone" className={labelClass}>Téléphone <span className="font-normal text-marine-700">(facultatif)</span></label>
        <input id="contact-phone" name="phone" type="tel" autoComplete="tel" maxLength={30} placeholder="+225 …" className={fieldClass()} />
      </div>
      <div>
        <label htmlFor="contact-subject" className={labelClass}>Motif</label>
        <select id="contact-subject" name="subject" defaultValue="JOIN" className={fieldClass()}>
          <option value="JOIN">Rejoindre le mouvement</option>
          <option value="ACTIVITY">Informations sur les activités</option>
          <option value="PARTNERSHIP">Partenariat</option>
          <option value="OTHER">Autre demande</option>
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="contact-message" className={labelClass}>Votre message</label>
        <textarea id="contact-message" name="message" required minLength={10} maxLength={2000} rows={5} placeholder="Décrivez votre demande en quelques lignes…" className={`${fieldClass()} resize-y`} />
      </div>
      <div className="sm:col-span-2">
        <label className="flex cursor-pointer items-start gap-3 text-[15px] leading-relaxed text-marine-800">
          <input name="consent" type="checkbox" required className={checkboxClass} />
          <span>J’accepte que le diocèse utilise ces informations pour répondre à ma demande.</span>
        </label>
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute h-px w-px overflow-hidden opacity-0" />
      </div>
      <div className="sm:col-span-2"><Turnstile siteKey={turnstileSiteKey} attempt={attempt} /></div>
      <div className="flex flex-col gap-4 border-t-2 border-marine-900 pt-5 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-sm text-[14px] leading-relaxed text-marine-700">Le motif aide l’équipe à classer votre demande. N’indiquez pas de données médicales ou confidentielles.</p>
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Envoi en cours…" : "Envoyer le message"}
          <span className={buttonDotClass}>{pending ? <SpinnerIcon /> : <ArrowIcon />}</span>
        </button>
      </div>
      {status === "success" && (
        <p role="status" className="flex items-start gap-3 rounded-[20px_20px_20px_6px] bg-ciel-100 p-4 text-[15px] leading-relaxed text-marine-950 sm:col-span-2">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-feuille-600 text-sable-50" aria-hidden="true"><CheckIcon className="h-4 w-4" /></span>
          Votre message a bien été transmis. Merci pour votre prise de contact.
        </p>
      )}
      {status === "error" && (
        <p role="alert" className="flex items-start gap-3 rounded-[20px_20px_20px_6px] bg-sable-100 p-4 text-[15px] leading-relaxed text-marine-950 sm:col-span-2">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-laterite-700 font-bold text-sable-50" aria-hidden="true">!</span>
          {serverMessage ?? "Votre message n’a pas pu être transmis. Vos informations sont conservées : réessayez dans quelques instants."}
        </p>
      )}
    </form>
  );
}
