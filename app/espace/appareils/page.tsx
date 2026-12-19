import Link from "next/link";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { getSession, listActiveSessions } from "@/lib/auth";
import { revokeDevice, revokeOtherDevices } from "./actions";

export const dynamic = "force-dynamic";

const methodLabels = { PASSWORD: "Mot de passe", GOOGLE: "Compte Google", RECOVERY: "Accès de secours" } as const;
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Abidjan" });

export default async function DevicesPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const sessions = await listActiveSessions(session.accountId);
  const others = sessions.filter((item) => item.id !== session.sessionId);

  return <main className="min-h-screen bg-sand px-4 py-8 text-on-surface sm:px-8"><div className="mx-auto max-w-3xl">
    <Link href={"/espace" as Route} className="text-sm font-semibold text-primary underline-offset-4 hover:underline">← Retour à mon espace</Link>
    <h1 className="mt-6 font-headline-lg text-headline-lg text-primary">Mes appareils connectés</h1>
    <p className="mt-2 max-w-prose text-sm leading-6 text-on-surface-variant">Chaque ligne est une connexion encore ouverte à votre compte. Si vous ne reconnaissez pas un appareil, déconnectez-le puis prévenez votre administrateur.</p>

    <ul className="mt-6 divide-y divide-outline-variant overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest">
      {sessions.map((item) => {
        const current = item.id === session.sessionId;
        return <li key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0">
            <p className="font-semibold text-primary">{item.device ?? "Appareil non identifié"}{current && <span className="ml-2 rounded-full bg-primary-fixed px-2.5 py-0.5 text-xs font-semibold text-on-primary-fixed">Cet appareil</span>}</p>
            <p className="mt-1 text-xs text-on-surface-variant">{methodLabels[item.method]} · connecté le {dateFormat.format(item.createdAt)} · dernière activité le {dateFormat.format(item.lastSeenAt)}</p>
          </div>
          <form action={revokeDevice}>
            <input type="hidden" name="sessionId" value={item.id} />
            <button type="submit" aria-label={current ? "Me déconnecter de cet appareil" : `Déconnecter ${item.device ?? "cet appareil"}`} className="min-h-11 rounded-full border border-outline px-4 text-sm font-semibold text-primary hover:bg-surface-container-low">{current ? "Me déconnecter" : "Déconnecter"}</button>
          </form>
        </li>;
      })}
    </ul>

    {others.length > 0 && <form action={revokeOtherDevices} className="mt-6">
      <button type="submit" className="min-h-11 rounded-full border border-error/50 px-5 text-sm font-semibold text-error hover:bg-error-container">Déconnecter tous les autres appareils ({others.length})</button>
    </form>}
  </div></main>;
}
