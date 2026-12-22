import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PortalFooter, PortalHeader, PublicPhoto } from "@/components/portal";
import { confidenceDotClass, confidenceLabels } from "@/components/portal/ConfidenceBadge";
import { ArrowIcon, ScarfMark } from "@/components/portal/PortalIcons";
import { getPublicParoisse } from "@/modules/organisation/public";
import { getLeaderPortrait, getParishCoverPhoto } from "@/lib/portal/public-photos";
import { plural } from "@/lib/portal/directory";
import { buttonDotClass, primaryButtonClass } from "@/components/portal/form-styles";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const paroisse = await getPublicParoisse(decodeURIComponent(id));
  return paroisse
    ? { title: `${paroisse.name} | Annuaire CV-AV Daloa`, description: `Équipes, responsables et informations documentées de la paroisse ${paroisse.name}, ${paroisse.ville.name}.` }
    : { title: "Paroisse introuvable | CV-AV Daloa", robots: { index: false, follow: true } };
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(date);
}

function latestLeaders(leaderships: { pastoralYear: string; role: string; person: { id: string; firstName: string; lastName: string; status: string } }[]) {
  const latestYear = leaderships[0]?.pastoralYear;
  return leaderships.filter(({ pastoralYear, person }) => person.status === "ACTIVE" && pastoralYear === latestYear);
}

// Noms des branches (repères publics). Les tranches d'âge restent privées.
const branchNames: Record<string, string> = { BENJAMIN: "Benjamin", CADET: "Cadet", AINE: "Aîné", MENEUR: "Meneur" };
const activityStatus: Record<string, string> = { COMPLETED: "Terminée", ONGOING: "En cours", PLANNED: "À venir" };

export default async function ParoisseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const paroisse = await getPublicParoisse(decodeURIComponent(id));
  if (!paroisse) notFound();

  const teams = paroisse.sections.flatMap((section) => section.teams.map((team) => ({ ...team, sectionName: section.name, currentLeaders: latestLeaders(team.leaderships) })));
  const coverPhoto = getParishCoverPhoto(paroisse.id);
  const doyenneHref = `/doyennes/${encodeURIComponent(paroisse.doyenne.id)}` as const;
  const confirmed = paroisse.confidence === "CONFIRMED_CURRENT";

  return (
    <div className="portail flex min-h-screen flex-col overflow-x-clip">
      <PortalHeader current="paroisses" />
      <main className="flex-1">
        <section aria-labelledby="paroisse-titre" className="mx-auto w-full max-w-[1440px] px-4 pt-4 sm:px-8 lg:px-12 lg:pt-8">
          <nav aria-label="Fil d’Ariane" className="flex flex-wrap items-center gap-x-2 text-[15px] text-marine-800">
            <Link href="/paroisses" className="inline-flex min-h-11 items-center font-semibold text-marine-900 underline-offset-[6px] hover:underline">Annuaire</Link>
            <span aria-hidden="true">/</span>
            <Link href={doyenneHref} className="inline-flex min-h-11 items-center font-semibold text-marine-900 underline-offset-[6px] hover:underline">{paroisse.doyenne.name}</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{paroisse.name}</span>
          </nav>

          <div className="mt-4 grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-8">
            <div className="lg:col-span-6">
              <h1 id="paroisse-titre" className="text-balance text-[clamp(2.4rem,5vw,4.5rem)] font-extrabold leading-[0.98] tracking-[-0.035em] text-marine-950">{paroisse.name}</h1>
              <p className="mt-5 text-[19px] leading-snug text-marine-800">
                {paroisse.ville.name} · <Link href={doyenneHref} className="font-semibold text-marine-900 underline decoration-foulard-500 decoration-2 underline-offset-[5px]">{paroisse.doyenne.name}</Link>
              </p>
              <p className="mt-5 flex items-center gap-2 text-[15px] font-semibold text-marine-900">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${confidenceDotClass[paroisse.confidence]}`} aria-hidden="true" />
                {confidenceLabels[paroisse.confidence]}
              </p>
              {!confirmed && <p className="mt-2 max-w-md text-[15px] leading-relaxed text-marine-700">Le rattachement est affiché à titre documentaire : il doit être confirmé avant d’être présenté comme actuel.</p>}
              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
                <Link href={`/pre-inscription?paroisse=${encodeURIComponent(paroisse.id)}`} className={primaryButtonClass}>
                  Rejoindre une équipe
                  <span className={buttonDotClass}><ArrowIcon /></span>
                </Link>
                <Link href="/#contact" className="inline-flex min-h-11 items-center font-semibold text-marine-900 underline decoration-foulard-500 decoration-2 underline-offset-[6px]">Poser une question</Link>
              </div>
            </div>

            {coverPhoto ? (
              <figure className="lg:col-span-6">
                <PublicPhoto src={coverPhoto} alt="Photo de l’église" label="Photo indisponible" placeholderPosition="center" className="cadre-foulard aspect-[4/3] shadow-pose" backgroundClassName="bg-sable-200" sizes="(max-width: 1024px) 100vw, 50vw" priority />
                <figcaption className="mt-3 text-[14px] text-marine-700">Église de la paroisse {paroisse.name}, {paroisse.ville.name}.</figcaption>
              </figure>
            ) : (
              <div className="forme-b relative flex aspect-[16/9] items-end overflow-hidden bg-caramel-400 p-6 sm:aspect-[4/3] sm:p-8 lg:col-span-6" aria-hidden="true">
                <ScarfMark className="absolute right-6 top-6 h-auto w-20 rotate-[10deg] sm:right-8 sm:top-8 sm:w-32 lg:w-40" />
                <span className="break-words text-[clamp(2.5rem,6vw,5rem)] font-extrabold leading-none tracking-[-0.035em] text-marine-950">{paroisse.ville.name}</span>
              </div>
            )}
          </div>
        </section>

        <section id="equipes" aria-labelledby="equipes-titre" className="scroll-mt-20 mx-auto grid w-full max-w-[1440px] gap-8 px-4 py-16 sm:px-8 lg:grid-cols-12 lg:px-12 lg:py-24">
          <div className="lg:col-span-4">
            <h2 id="equipes-titre" className="text-balance text-[clamp(2rem,3.6vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950">Sections et équipes.</h2>
            <p className="mt-4 max-w-md text-[17px] leading-relaxed text-marine-800">
              {teams.length > 0
                ? `${plural(teams.length, "équipe")} dans ${plural(paroisse.sections.length, "section")}, avec les responsables de l’année pastorale en cours.`
                : "L’organisation de la paroisse reste à documenter."}
            </p>
          </div>
          <div className="lg:col-span-7 lg:col-start-6">
            {teams.length > 0 ? (
              <ul className="border-t-2 border-marine-900">
                {teams.map((team) => (
                  <li key={team.id} className="grid gap-4 border-b border-marine-900/15 py-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-6">
                    <div className="min-w-0">
                      <h3 className="text-[20px] font-extrabold leading-tight text-marine-950">{team.name}</h3>
                      <p className="mt-1 text-[15px] text-marine-800">
                        {team.sectionName}
                        {team.targetGradeCode && ` · Branche ${branchNames[team.targetGradeCode] ?? team.targetGradeCode.toLocaleLowerCase("fr-FR")}`}
                      </p>
                    </div>
                    {team.currentLeaders.length > 0 ? (
                      <ul className="grid gap-3" aria-label={`Responsables de l’équipe ${team.name}`}>
                        {team.currentLeaders.map(({ person, role }) => {
                          const portrait = getLeaderPortrait(person.id);
                          const initials = `${person.firstName[0] ?? ""}${person.lastName[0] ?? ""}`;
                          return (
                            <li key={`${team.id}-${person.id}`} className="flex min-w-0 items-center gap-3">
                              {portrait ? (
                                <PublicPhoto src={portrait} alt={`Portrait de ${person.firstName} ${person.lastName}`} label={initials} className="h-12 w-12 shrink-0 rounded-full" sizes="48px" />
                              ) : (
                                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ciel-200 text-[15px] font-bold text-marine-950" aria-hidden="true">{initials}</span>
                              )}
                              <span className="min-w-0">
                                <strong className="block truncate text-[16px] font-bold text-marine-950">{person.firstName} {person.lastName}</strong>
                                <span className="text-[14px] text-marine-700">{role === "LEADER" ? "Responsable" : "Assistant"}</span>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="self-center text-[15px] text-marine-700">Responsable à documenter.</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-[24px_24px_24px_8px] bg-sable-100 p-6">
                <h3 className="text-[20px] font-extrabold text-marine-950">Les équipes sont à documenter.</h3>
                <p className="mt-2 text-[17px] leading-relaxed text-marine-800">La fiche sera complétée lorsque la paroisse aura transmis son organisation.</p>
              </div>
            )}
          </div>
        </section>

        <section id="activites" aria-labelledby="activites-titre" className="scroll-mt-20 border-t border-marine-900/10">
          <div className="mx-auto grid w-full max-w-[1440px] gap-8 px-4 py-16 sm:px-8 lg:grid-cols-12 lg:px-12 lg:py-24">
            <div className="lg:col-span-4">
              <h2 id="activites-titre" className="text-balance text-[clamp(2rem,3.6vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950">Activités publiées.</h2>
              <p className="mt-4 max-w-md text-[17px] leading-relaxed text-marine-800">Les activités de la paroisse apparaissent ici une fois validées pour publication.</p>
            </div>
            <div className="lg:col-span-7 lg:col-start-6">
              {paroisse.activities.length > 0 ? (
                <ul className="border-t-2 border-marine-900">
                  {paroisse.activities.map((activity) => (
                    <li key={activity.id} className="grid gap-1 border-b border-marine-900/15 py-4 sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                      <time className="text-[15px] tabular-nums text-marine-700" dateTime={activity.startDate.toISOString()}>{formatDate(activity.startDate)}</time>
                      <div className="min-w-0">
                        <h3 className="text-[17px] font-bold text-marine-950">{activity.name}</h3>
                        <p className="mt-0.5 text-[15px] text-marine-800">{activity.activityType.name}{activity.location ? ` · ${activity.location}` : ""}</p>
                      </div>
                      <span className="justify-self-start rounded-full bg-ciel-100 px-3 py-1 text-[14px] font-semibold text-marine-900">{activityStatus[activity.status] ?? "À venir"}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-[24px_24px_24px_8px] bg-sable-100 p-6">
                  <h3 className="text-[20px] font-extrabold text-marine-950">Aucune activité publiée pour l’instant.</h3>
                  <p className="mt-2 text-[17px] leading-relaxed text-marine-800">Les actualités apparaîtront ici lorsqu’elles seront renseignées et validées.</p>
                </div>
              )}
              <p className="mt-10 text-[14px] leading-relaxed text-marine-700">
                Source : {paroisse.source ?? "à documenter"}{paroisse.sourceDate ? ` (${formatDate(paroisse.sourceDate)})` : ""}.
                {paroisse.address && <> Adresse publiée : {paroisse.address}.</>}
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="rejoindre-titre" className="bg-ciel-200 text-marine-950">
          <div className="mx-auto grid w-full max-w-[1440px] gap-8 px-4 py-16 sm:px-8 lg:grid-cols-12 lg:items-end lg:px-12 lg:py-20">
            <div className="lg:col-span-7">
              <h2 id="rejoindre-titre" className="text-balance text-[clamp(2rem,3.6vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.03em]">Rejoindre le mouvement dans cette paroisse.</h2>
              <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-marine-800">La pré-inscription n’active aucun compte : un responsable de la paroisse vérifie d’abord la demande.</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 lg:col-span-5 lg:justify-end">
              <Link href={`/pre-inscription?paroisse=${encodeURIComponent(paroisse.id)}`} className={primaryButtonClass}>
                Demander une adhésion
                <span className={buttonDotClass}><ArrowIcon /></span>
              </Link>
              <Link href={doyenneHref} className="inline-flex min-h-11 items-center font-semibold text-marine-900 underline decoration-foulard-500 decoration-2 underline-offset-[6px]">Autres paroisses du doyenné</Link>
            </div>
          </div>
        </section>
      </main>
      <PortalFooter />
    </div>
  );
}
