"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { CopyButton } from "@/components/registration/CopyButton";

function Value({ label, value, copyLabel }: { label: string; value: string; copyLabel: string }) {
  return <div>
    <dt className="text-[15px]">{label}</dt>
    <dd className="mt-1 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4"><code className="max-w-full select-all break-all rounded-xl bg-white px-3 py-2 font-mono text-[17px] font-semibold text-marine-950">{value}</code><CopyButton text={value} label={copyLabel} /></dd>
  </div>;
}

/** Remplace le formulaire après la création d'un compte : les secrets sont montrés une seule fois. */
export function AccountCreated({ title, intro, name, username, temporaryPassword, invitationUrl, children }: { title: string; intro?: ReactNode; name: string; username: string; temporaryPassword?: string; invitationUrl?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Le bouton qui avait le focus disparaît : le focus suit le résultat.
  useEffect(() => { ref.current?.focus(); }, []);
  return <div ref={ref} tabIndex={-1} role="status" className="forme-d scroll-mt-28 bg-ciel-200 p-5 shadow-pose focus:outline-none sm:p-7">
    <h2 className="text-[21px] font-extrabold leading-tight text-marine-950">{title}</h2>
    {intro && <p className="mt-1 text-[15px] leading-6">{intro}</p>}
    <dl className="mt-5 grid gap-4">
      <Value label="Identifiant" value={username} copyLabel="Copier l’identifiant" />
      {temporaryPassword && <Value label="Mot de passe provisoire" value={temporaryPassword} copyLabel="Copier le mot de passe" />}
      {invitationUrl && <Value label="Lien de connexion avec Google, valable 72 heures et une seule fois" value={invitationUrl} copyLabel="Copier le lien" />}
    </dl>
    {(temporaryPassword || invitationUrl) && <p className="mt-5 max-w-prose text-[15px] leading-6">Transmettez ces informations à {name}, en main propre ou par message direct. <strong className="text-marine-950">Elles ne seront plus affichées une fois cette page quittée.</strong>{temporaryPassword && " Le mot de passe sera à changer à la première connexion."}</p>}
    <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap">{children}</div>
  </div>;
}
