import { redirect } from "next/navigation";
import { AccountShell } from "@/components/account/AccountShell";
import { Notice, Panel, rowClass, rowListClass } from "@/components/admin/AdminUi";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { dangerButtonClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";
import { getSession, listActiveSessions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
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

  return (
    <AccountShell session={session} current="/espace/appareils" title="Mes appareils connectés" intro="Chaque ligne est une connexion encore ouverte à votre compte. Si vous ne reconnaissez pas un appareil, déconnectez-le puis prévenez votre administrateur.">
      <Panel id="google-titre" title="Connexion avec Google" shape="b">
        {query.google === "lie" && <Notice tone="success" className="mb-4">Votre compte Google est maintenant lié.</Notice>}
        {googleIdentity
          ? <p className="max-w-2xl text-[15px] leading-6">Lié à <strong className="break-all text-marine-950">{googleIdentity.emailAtLink}</strong> depuis le {dateFormat.format(googleIdentity.linkedAt)}. Pour l’encadrement, le mot de passe n’est plus accepté : connectez-vous avec Google.</p>
          : <>
            <p className="max-w-2xl text-[15px] leading-6">Liez votre compte Google pour vous connecter sans mot de passe. Les responsables diocésains, de doyenné, de paroisse et les aumôniers devront l’utiliser.</p>
            <a href="/auth/google/start?lier=1" className={`mt-4 ${toolButtonClass}`}>Lier mon compte Google</a>
          </>}
      </Panel>

      <Panel flush id="appareils" title={sessions.length > 1 ? `${sessions.length} connexions ouvertes` : "1 connexion ouverte"}>
        <ul className={rowListClass}>{sessions.map((item) => {
          const current = item.id === session.sessionId;
          return <li key={item.id} className={`${rowClass} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-[17px] font-bold text-marine-950">{item.device ?? "Appareil non identifié"}{current && <StatusBadge tone="positive">Cet appareil</StatusBadge>}</p>
              <p className="mt-0.5 text-[15px] leading-6">{methodLabels[item.method]}, connecté le {dateFormat.format(item.createdAt)}. Dernière activité le {dateFormat.format(item.lastSeenAt)}.</p>
            </div>
            <form action={revokeDevice} className="shrink-0">
              <input type="hidden" name="sessionId" value={item.id} />
              <button type="submit" aria-label={current ? "Me déconnecter de cet appareil" : `Déconnecter ${item.device ?? "cet appareil"}`} className={secondaryButtonClass}>{current ? "Me déconnecter" : "Déconnecter"}</button>
            </form>
          </li>;
        })}</ul>
      </Panel>

      {others.length > 0 && <form action={revokeOtherDevices}><button type="submit" className={dangerButtonClass}>Déconnecter tous les autres appareils ({others.length})</button></form>}
    </AccountShell>
  );
}
