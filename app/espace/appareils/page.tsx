import Link from "next/link";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { getSession, listActiveSessions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { roleHomePath } from "@/lib/role-home";
import { revokeDevice, revokeOtherDevices } from "./actions";

export const dynamic = "force-dynamic";

const methodLabels = { PASSWORD: "Mot de passe", GOOGLE: "Compte Google", RECOVERY: "Accès de secours" } as const;
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Abidjan" });

export default async function DevicesPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [sessions, googleIdentity, query] = await Promise.all([
    listActiveSessions(session.accountId),
    prisma.authIdentity.findFirst({ where: { accountId: session.accountId, provider: "google" }, select: { emailAtLink: true, linkedAt: true } }),
    searchParams,
  ]);
  const others = sessions.filter((item) => item.id !== session.sessionId);

  return <main className="min-h-screen bg-sand px-4 py-8 text-on-surface sm:px-8"><div className="mx-auto max-w-3xl">
    <Link href={roleHomePath(session.roles) as Route} className="text-sm font-semibold text-primary underline-offset-4 hover:underline">← Retour à mon espace</Link>
    <h1 className="mt-6 font-headline-lg text-headline-lg text-primary">Mes appareils connectés</h1>
    <p className="mt-2 max-w-prose text-sm leading-6 text-on-surface-variant">Chaque ligne est une connexion encore ouverte à votre compte. Si vous ne reconnaissez pas un appareil, déconnectez-le puis prévenez votre administrateur.</p>

    <section aria-labelledby="google-titre" className="mt-6 rounded-2xl border border-outline-variant bg-surface-container-lowest p-5">
      <h2 id="google-titre" className="font-semibold text-primary">Connexion avec Google</h2>
      {query.google === "lie" && <p role="status" className="mt-2 text-sm font-medium text-primary">Votre compte Google est maintenant lié.</p>}
      {googleIdentity
        ? <p className="mt-2 text-sm text-on-surface-variant">Lié à {googleIdentity.emailAtLink} depuis le {dateFormat.format(googleIdentity.linkedAt)}. Pour l’encadrement, le mot de passe n’est plus accepté : connectez-vous avec Google.</p>
        : <>
          <p className="mt-2 text-sm text-on-surface-variant">Liez votre compte Google pour vous connecter sans mot de passe. Les responsables diocésains, de doyenné, de paroisse et les aumôniers devront l’utiliser.</p>
          <a href="/auth/google/start?lier=1" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary hover:bg-primary/90">Lier mon compte Google</a>
        </>}
    </section>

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
