import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAdminContext } from "@/lib/admin/context";
import { isDiocesanArbiter } from "@/lib/members/pre-registration-review";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { EmptyState, PageHeader, Panel, rowClass, rowListClass } from "@/components/admin/AdminUi";
import { formatDateTime } from "@/components/admin/format";
import { secondaryButtonClass, textLinkClass } from "@/components/portal/form-styles";
import type { PublicContactRequest } from "@/lib/generated/prisma/client";
import { MessageAlerts } from "@/components/admin/MessageAlerts";
import { pushKeys } from "@/lib/push";
import { updateContactMessage } from "./actions";

/** Mêmes motifs que le formulaire public (components/portal/PublicContact.tsx). */
const subjects: Record<string, string> = { JOIN: "Rejoindre le mouvement", ACTIVITY: "Informations sur les activités", PARTNERSHIP: "Partenariat", OTHER: "Autre demande" };

function Message({ item }: { item: PublicContactRequest }) {
  const open = item.status === "NEW";
  return (
    <li id={item.id} className={`${rowClass} grid gap-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h3 className="break-words text-[17px] font-bold text-marine-950">{item.fullName}</h3><p className="text-[15px] leading-6">Reçu le <time dateTime={item.createdAt.toISOString()}>{formatDateTime(item.createdAt)}</time></p></div>
        <StatusBadge tone={open ? "warning" : "neutral"}>{subjects[item.subject] ?? "Autre demande"}</StatusBadge>
      </div>
      <p className="max-w-2xl whitespace-pre-line break-words text-[15px] leading-6 text-marine-950">{item.message}</p>
      <div className="flex flex-wrap items-center gap-x-5 text-[15px]">
        <a href={`mailto:${item.email}`} className={`inline-flex min-h-11 items-center break-all ${textLinkClass}`}>{item.email}</a>
        {item.phone && <a href={`tel:${item.phone.replace(/[^+\d]/g, "")}`} className={`inline-flex min-h-11 items-center ${textLinkClass}`}>{item.phone}</a>}
      </div>
      <form action={updateContactMessage}>
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="status" value={open ? "CLOSED" : "NEW"} />
        <button aria-label={`${open ? "Marquer comme traité" : "Remettre à traiter"} : ${item.fullName}`} className={secondaryButtonClass}>{open ? "Marquer comme traité" : "Remettre à traiter"}</button>
      </form>
    </li>
  );
}

export default async function ContactMessagesPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!isDiocesanArbiter(session.roles)) redirect("/admin/dashboard");
  const context = await getAdminContext(session, "SUPER_ADMIN");
  if (!context) redirect("/admin/dashboard");
  // Les plus anciens d'abord : au-delà de 100, les suivants apparaissent à mesure qu'on les traite.
  const [open, closed] = await Promise.all([
    prisma.publicContactRequest.findMany({ where: { status: "NEW" }, orderBy: { createdAt: "asc" }, take: 100 }),
    prisma.publicContactRequest.findMany({ where: { status: "CLOSED" }, orderBy: { updatedAt: "desc" }, take: 50 }),
  ]);

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Messages" intro="Les messages envoyés depuis le formulaire de contact du site. Répondez par e-mail ou par téléphone, puis marquez le message comme traité." action={<a href="#alertes" className={secondaryButtonClass}>Régler les notifications</a>} />
      <div className="grid gap-6">
        <Panel flush id="messages-a-traiter" title="À traiter">
          {open.length ? <ul className={rowListClass}>{open.map((item) => <Message key={item.id} item={item} />)}</ul> : <EmptyState title="Aucun message en attente">Quand un visiteur écrit depuis le site, son message arrive ici.</EmptyState>}
        </Panel>
        {closed.length > 0 && <Panel flush id="messages-traites" title="Traités" intro="Les 50 derniers." shape="b"><ul className={rowListClass}>{closed.map((item) => <Message key={item.id} item={item} />)}</ul></Panel>}
        <MessageAlerts publicKey={pushKeys()?.publicKey} />
      </div>
    </ScopedAdminShell>
  );
}
