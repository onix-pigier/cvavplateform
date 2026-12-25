import type { ReactNode } from "react";
import Link from "next/link";
import { MemberHeader } from "@/components/account/MemberHeader";
import { AdminIcon, type AdminIconName } from "@/components/admin/AdminIcons";
import { EmptyState, Fact, Panel, rowClass, rowListClass } from "@/components/admin/AdminUi";
import { deaneryLabel, formatDate, formatDayTime, requestStatusBadges } from "@/components/admin/format";
import { PersonAvatar } from "@/components/admin/PersonAvatar";
import { StatusBadge, type BadgeTone } from "@/components/dashboard/StatusBadge";
import { textLinkClass, toolButtonClass } from "@/components/portal/form-styles";
import { accountPages } from "@/lib/admin/nav";

type Membership = {
  id: string;
  parish: string;
  deanery: string;
  section: string;
  team: string | null;
  pastoralYear: string;
};
type PresenceItem = { id: string; date: Date; activity: string; present: boolean };
type ActivityItem = { id: string; name: string; startDate: Date; endDate: Date; location: string | null; type: string; status: string };
type ContributionItem = { id: string; year: string; code: string; expected: number; paid: number; status: string };
type CertificateRequestItem = { id: string; type: string; status: string; createdAt: Date; number: string | null; certificateStatus: string | null };

type Props = {
  person: { firstName: string; lastName: string; username: string; photo: string | null };
  memberships: Membership[];
  currentGrade: string | null;
  presentCount: number;
  attendanceTotal: number;
  pastoralYear: string | null;
  recentPresences: PresenceItem[];
  upcomingActivities: ActivityItem[];
  contributions: ContributionItem[];
  certificateRequests: CertificateRequestItem[];
};

const paymentStatuses: Record<string, { label: string; tone: BadgeTone }> = {
  UP_TO_DATE: { label: "À jour", tone: "positive" },
  PARTIAL: { label: "Partielle", tone: "warning" },
  LATE: { label: "À régulariser", tone: "danger" },
};
const unknownStatus = { label: "Statut à vérifier", tone: "neutral" } as const;
const money = (value: number) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} FCFA`;

const sections: { href: string; label: string; icon: AdminIconName }[] = [
  { href: "#resume", label: "Mon tableau de bord", icon: "home" },
  { href: "#activites", label: "Activités et présences", icon: "calendar" },
  { href: "#attestations", label: "Demandes et attestations", icon: "stamp" },
  { href: "#cotisations", label: "Cotisations", icon: "journal" },
  { href: "#rattachement", label: "Ma paroisse et ma section", icon: "church" },
];
const navItem = "flex min-h-11 items-center gap-3 rounded-2xl px-3 py-1.5 text-[15px] font-medium text-sable-50 transition-colors hover:bg-marine-700";

function MemberNav() {
  return (
    <nav aria-label="Navigation de mon espace" className="grid gap-5">
      <ul className="grid gap-0.5">{sections.map((item) => <li key={item.href}><a href={item.href} className={navItem}><AdminIcon name={item.icon} />{item.label}</a></li>)}</ul>
      <div>
        <p className="mb-1 px-3 text-[13px] font-medium text-ciel-200">Mon compte</p>
        <ul className="grid gap-0.5">{accountPages.map((page) => <li key={page.path}><Link href={page.path} className={navItem}><AdminIcon name={page.icon} />{page.label}</Link></li>)}</ul>
      </div>
    </nav>
  );
}

/** Bloc du tableau de bord, atteint par le menu : l'ancre garde le titre visible. */
const Anchor = ({ id, children }: { id: string; children: ReactNode }) => <div id={id} className="scroll-mt-6">{children}</div>;

export function ScopedMemberDashboard({ person, memberships, currentGrade, presentCount, attendanceTotal, pastoralYear, recentPresences, upcomingActivities, contributions, certificateRequests }: Props) {
  const [membership] = memberships;
  const [next] = upcomingActivities;
  return (
    <div className="portail min-h-screen">
      <MemberHeader subtitle={`Espace militant · ${person.username}`} />
      <div className="mx-auto max-w-[1200px] px-4 pb-16 sm:px-6 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8">
        <aside className="sticky top-5 my-5 hidden max-h-[calc(100dvh-2.5rem)] self-start overflow-y-auto rounded-[28px_28px_28px_8px] bg-marine-900 p-3 shadow-pose lg:block print:hidden"><MemberNav /></aside>
        <details className="group mt-4 rounded-[28px_8px_28px_28px] bg-marine-900 p-2 text-sable-50 lg:hidden">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">Menu<AdminIcon name="chevron" className="h-5 w-5 transition-transform group-open:rotate-180" /></summary>
          <div className="pt-2"><MemberNav /></div>
        </details>

        <main className="grid min-w-0 gap-6 pt-6 lg:pt-8">
          <section id="resume" aria-label="En bref" className="grid gap-6">
            <header className="flex items-center gap-4 sm:gap-6">
              <PersonAvatar size="lg" firstName={person.firstName} lastName={person.lastName} photo={person.photo} />
              <div className="min-w-0">
                <h1 className="text-balance break-words text-[30px] font-extrabold leading-[1.05] tracking-[-0.03em] text-marine-950 sm:text-[38px]">Bonjour, {person.firstName}.</h1>
                <p className="mt-2 text-[15px] leading-6">{membership ? <>{membership.section}{membership.team ? `, ${membership.team}` : ""}<span className="block">{membership.parish}, {deaneryLabel(membership.deanery)}</span></> : "Aucune paroisse n’est liée à votre compte."}</p>
              </div>
            </header>

            <div className="forme-a bg-marine-900 p-5 text-sable-50 shadow-pose sm:p-7">
              <h2 className="text-[15px] font-medium text-ciel-200">Prochaine activité</h2>
              {next
                ? <><p className="mt-1 text-[26px] font-extrabold leading-tight tracking-[-0.02em]">{next.name}</p><p className="mt-1 text-[15px] leading-6 text-ciel-200">{next.type}, {formatDayTime(next.startDate)}{next.location ? ` · ${next.location}` : ""}</p></>
                : <p className="mt-1 text-[17px] leading-7">Rien de prévu pour l’instant. Les activités de votre section s’afficheront ici.</p>}
            </div>

            <dl className="forme-d grid gap-x-8 gap-y-4 bg-ciel-200 p-5 shadow-pose sm:grid-cols-3 sm:p-7">
              <Fact label="Grade">{currentGrade ?? "Non renseigné"}</Fact>
              <Fact label="Présences">{attendanceTotal ? `${presentCount} sur ${attendanceTotal} ${attendanceTotal > 1 ? "appels" : "appel"}` : "Aucun appel enregistré"}</Fact>
              <Fact label="Année pastorale">{pastoralYear ?? "Non renseignée"}</Fact>
            </dl>
          </section>

          <Anchor id="activites">
            <Panel flush id="activites-titre" title="Activités et présences" shape="b">
              {upcomingActivities.length ? <ul className={rowListClass}>{upcomingActivities.map((activity) => (
                <li key={activity.id} className={`${rowClass} flex flex-wrap items-center justify-between gap-3`}>
                  <div className="min-w-0"><p className="text-[17px] font-bold leading-snug text-marine-950">{activity.name}</p><p className="mt-0.5 text-[15px] leading-6">{activity.type}, {formatDayTime(activity.startDate)}{activity.location ? ` · ${activity.location}` : ""}</p></div>
                  <StatusBadge tone={activity.status === "ONGOING" ? "positive" : "info"}>{activity.status === "ONGOING" ? "En cours" : "À venir"}</StatusBadge>
                </li>
              ))}</ul> : <EmptyState title="Aucune activité à venir">Les activités de votre paroisse et de votre section s’afficheront ici.</EmptyState>}
              <div className="border-t border-marine-900/10">
                <h3 className="px-5 pb-1 pt-5 text-[17px] font-bold text-marine-950 sm:px-7">Présences récentes</h3>
                {recentPresences.length ? <ul className={rowListClass}>{recentPresences.map((presence) => (
                  <li key={presence.id} className={`${rowClass} flex flex-wrap items-center justify-between gap-3`}><p className="min-w-0 text-[15px] leading-6"><strong className="text-marine-950">{presence.activity}</strong>, le {formatDate(presence.date)}</p><StatusBadge tone={presence.present ? "positive" : "neutral"}>{presence.present ? "Présent" : "Absent"}</StatusBadge></li>
                ))}</ul> : <p className="px-5 pb-6 text-[15px] leading-6 sm:px-7">Aucune présence enregistrée pour l’instant.</p>}
              </div>
            </Panel>
          </Anchor>

          <Anchor id="attestations">
            <Panel flush id="attestations-titre" title="Demandes et attestations" shape="c">
              {certificateRequests.length ? <ul className={rowListClass}>{certificateRequests.map((request) => {
                const revoked = request.certificateStatus === "REVOKED";
                const badge = revoked ? { label: "Attestation révoquée", tone: "danger" as const } : requestStatusBadges[request.status as keyof typeof requestStatusBadges] ?? unknownStatus;
                return <li key={request.id} className={`${rowClass} flex flex-wrap items-center justify-between gap-3`}>
                  <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 text-[17px] font-bold text-marine-950">{request.type}<StatusBadge tone={badge.tone}>{badge.label}</StatusBadge></p><p className="mt-0.5 text-[15px] leading-6">Demande du {formatDate(request.createdAt)}{request.number ? ` · N° ${request.number}` : ""}</p></div>
                  {request.certificateStatus === "VALID" && <a href={`/api/requests/${encodeURIComponent(request.id)}/certificate`} className={toolButtonClass}>Télécharger le PDF</a>}
                </li>;
              })}</ul> : <EmptyState title="Aucune demande">Pour une attestation, parlez-en à votre responsable : il envoie la demande et vous téléchargez le document ici.</EmptyState>}
            </Panel>
          </Anchor>

          <Anchor id="cotisations">
            <Panel flush id="cotisations-titre" title="Cotisations" shape="d">
              {contributions.length ? <ul className={rowListClass}>{contributions.map((item) => {
                const badge = paymentStatuses[item.status] ?? unknownStatus;
                return <li key={item.id} className={`${rowClass} flex flex-wrap items-center justify-between gap-3`}><p className="flex flex-wrap items-center gap-2 text-[17px] font-bold text-marine-950">{item.year} · {item.code}<StatusBadge tone={badge.tone}>{badge.label}</StatusBadge></p><p className="text-[15px] tabular-nums"><strong className="text-marine-950">{money(item.paid)}</strong> versés sur {money(item.expected)}</p></li>;
              })}</ul> : <EmptyState title="Aucune cotisation enregistrée" />}
            </Panel>
          </Anchor>

          <Anchor id="rattachement">
            <Panel flush id="rattachement-titre" title="Ma paroisse et ma section">
              {memberships.length ? <ul className={rowListClass}>{memberships.map((item) => (
                <li key={item.id} className={rowClass}><dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-4"><Fact label="Paroisse">{item.parish}</Fact><Fact label="Doyenné">{deaneryLabel(item.deanery)}</Fact><Fact label="Section et équipe">{[item.section, item.team].filter(Boolean).join(", ")}</Fact><Fact label="Année pastorale">{item.pastoralYear}</Fact></dl></li>
              ))}</ul> : <EmptyState title="Aucune paroisse liée à votre compte">Contactez le responsable de votre paroisse.</EmptyState>}
            </Panel>
          </Anchor>

          <p className="text-[14px] leading-6 text-marine-700">Ces informations sont personnelles. Seuls vous et les responsables autorisés les voient. <Link href="/legal/confidentialite" className={textLinkClass}>Politique de confidentialité</Link></p>
        </main>
      </div>
    </div>
  );
}
