import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PortalFooter, PortalHeader } from "@/components/portal";
import { confidenceDotClass, confidenceLabels } from "@/components/portal/ConfidenceBadge";
import { ArrowIcon, ExternalIcon, Notch, ScarfMark } from "@/components/portal/PortalIcons";
import { getPublicDoyenne } from "@/modules/organisation/public";
import { getDeaneryCover, getParishCoverPhoto } from "@/lib/portal/public-photos";
import { plural, stripDeaneryPrefix } from "@/lib/portal/directory";
import { buttonDotClass, lightButtonClass } from "@/components/portal/form-styles";
import type { DataConfidence } from "@/lib/generated/prisma/enums";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const doyenne = await getPublicDoyenne(decodeURIComponent(id));
  return doyenne
    ? { title: `${doyenne.name} | Annuaire CV-AV Daloa`, description: `Paroisses et équipes documentées du doyenné ${doyenne.name}, diocèse de Daloa.` }
    : { title: "Doyenné introuvable | CV-AV Daloa", robots: { index: false, follow: true } };
}

const levels: DataConfidence[] = ["CONFIRMED_CURRENT", "OFFICIAL_HISTORICAL", "HISTORICAL_TO_VERIFY", "TO_DOCUMENT"];
const shapes = ["forme-a", "forme-b", "forme-c", "forme-d"];
const plainGrounds = ["bg-ciel-200", "bg-sable-200", "bg-caramel-300"];

function listing(items: string[]) {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} et ${items[items.length - 1]}`;
}

export default async function DoyenneDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doyenne = await getPublicDoyenne(decodeURIComponent(id));
  if (!doyenne) notFound();

  const parishes = doyenne.paroisses.map((parish) => ({ ...parish, cover: getParishCoverPhoto(parish.id) }));
  const teamCount = parishes.reduce((total, parish) => total + parish.teamCount, 0);
  const villes = [...new Set(parishes.map((parish) => parish.ville.name))];
  const tally = levels.map((level) => ({ level, count: parishes.filter((parish) => parish.confidence === level).length })).filter(({ count }) => count > 0);
  const cover = getDeaneryCover(doyenne.id, parishes.map((parish) => ({ id: parish.id, name: parish.name, confidence: parish.confidence, villeName: parish.ville.name })));
  const shortName = stripDeaneryPrefix(doyenne.name);

  return (
    <div className="portail flex min-h-screen flex-col overflow-x-clip">
      <PortalHeader current="paroisses" />
      <main className="flex-1">
        <section aria-labelledby="doyenne-titre" className="mx-auto w-full max-w-[1440px] px-4 pt-4 sm:px-8 lg:px-12 lg:pt-8">
          <nav aria-label="Fil d’Ariane" className="flex flex-wrap items-center gap-x-2 text-[15px] text-marine-800">
            <Link href="/paroisses" className="inline-flex min-h-11 items-center font-semibold text-marine-900 underline-offset-[6px] hover:underline">Annuaire</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{doyenne.name}</span>
          </nav>

          <div className="mt-3 grid gap-3 lg:grid-cols-12 lg:gap-4">
            <div className="forme-a flex flex-col bg-marine-900 p-6 text-sable-50 sm:p-10 lg:col-span-7 lg:min-h-[34rem] lg:p-12">
              <h1 id="doyenne-titre" className="text-balance leading-[0.98] tracking-[-0.035em]">
                <span className="block text-[clamp(1.25rem,2vw,1.6rem)] font-medium tracking-[-0.01em] text-ciel-200">Doyenné</span>
                <span className="mt-2 block text-[clamp(2.4rem,5vw,4.5rem)] font-extrabold">{shortName}</span>
              </h1>
              <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ciel-100">
                {parishes.length > 0
                  ? `${plural(parishes.length, "paroisse")} du diocèse de Daloa, à ${listing(villes)}.`
                  : "Aucune paroisse n’est encore publiée pour ce doyenné."}
              </p>
              {tally.length > 0 && (
                <dl className="mt-6 grid gap-2 text-[15px]" aria-label="Vérification des paroisses">
                  {tally.map(({ level, count }) => (
                    <div key={level} className="flex items-center gap-3">
                      <dt className="order-2 flex items-center gap-2 text-ciel-100">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-sable-50/80 ${confidenceDotClass[level]}`} aria-hidden="true" />
                        {confidenceLabels[level]}
                      </dt>
                      <dd className="order-1 w-6 text-right font-bold tabular-nums">{count}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-10">
                <Link href={`/pre-inscription?doyenne=${encodeURIComponent(doyenne.id)}`} className={lightButtonClass}>
                  Demander une adhésion
                  <span className={buttonDotClass}><ArrowIcon /></span>
                </Link>
                <Link href={`/paroisses?doyenneId=${encodeURIComponent(doyenne.id)}#liste`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-sable-50 underline decoration-foulard-500 decoration-2 underline-offset-[6px]">
                  Filtrer l’annuaire sur ce doyenné
                </Link>
              </div>
            </div>

            {cover?.kind === "portrait" ? (
              <figure className="forme-b relative flex min-h-[24rem] flex-col justify-end overflow-hidden bg-caramel-400 lg:col-span-5 lg:min-h-0">
                <Image src={cover.src} alt={cover.alt} fill priority sizes="(max-width: 1024px) 100vw, 40vw" className="object-contain object-bottom mix-blend-multiply" />
                <figcaption className="relative z-10 m-3 max-w-xs rounded-[20px_20px_20px_6px] bg-sable-50 p-4 text-[15px] leading-snug text-marine-800 shadow-pose">
                  {cover.subject}, dont le doyenné porte le nom.
                </figcaption>
              </figure>
            ) : cover ? (
              <figure className="forme-b relative flex min-h-[20rem] flex-col justify-end overflow-hidden bg-sable-200 lg:col-span-5 lg:min-h-0">
                <Image src={cover.src} alt="Photo de l’église" fill priority sizes="(max-width: 1024px) 100vw, 40vw" className="object-cover" />
                <figcaption className="relative z-10 m-3 max-w-xs rounded-[20px_20px_20px_6px] bg-sable-50 p-4 text-[15px] leading-snug text-marine-800 shadow-pose">Église de la paroisse {cover.subject}.</figcaption>
              </figure>
            ) : (
              <div className="forme-b relative h-40 overflow-hidden bg-sable-100 sm:h-auto sm:min-h-[20rem] lg:col-span-5 lg:min-h-0" aria-hidden="true">
                <ScarfMark className="absolute left-1/2 top-1/2 h-auto w-28 -translate-x-1/2 -translate-y-1/2 rotate-[10deg] sm:w-48 lg:w-64" />
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="paroisses-titre" className="mx-auto w-full max-w-[1440px] px-4 py-16 sm:px-8 lg:px-12 lg:py-24">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b-2 border-marine-900 pb-4">
            <h2 id="paroisses-titre" className="text-balance text-[clamp(2rem,3.6vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950">Les paroisses du doyenné.</h2>
            <p className="text-[17px] tabular-nums text-marine-800">
              {plural(parishes.length, "paroisse")} · {teamCount > 0 ? `${plural(teamCount, "équipe")} ${teamCount > 1 ? "référencées" : "référencée"}` : "équipes à documenter"}
            </p>
          </div>

          {parishes.length > 0 ? (
            <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
              {parishes.map((parish, index) => (
                <li key={parish.id}>
                  <Link href={`/paroisses/${encodeURIComponent(parish.id)}`} className={`tuile ${shapes[index % shapes.length]} h-full ${parish.cover ? "bg-sable-100" : plainGrounds[index % plainGrounds.length]}`}>
                    {parish.cover ? (
                      <div className="relative aspect-[4/3] overflow-hidden bg-sable-200">
                        <Image src={parish.cover} alt={`Église de la paroisse ${parish.name}, ${parish.ville.name}`} fill loading={parish.cover === cover?.src ? "eager" : undefined} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="tuile-photo object-cover" />
                      </div>
                    ) : null}
                    <div className={`flex flex-1 flex-col gap-1 p-5 pr-[76px] lg:pr-[88px] ${parish.cover ? "min-h-[8.5rem]" : "min-h-[13rem] justify-end"}`}>
                      <h3 className={`font-extrabold leading-tight text-marine-950 ${parish.cover ? "text-[20px]" : "text-balance text-[clamp(1.5rem,2.4vw,2rem)] tracking-[-0.02em]"}`}>{parish.name}</h3>
                      <p className="text-[15px] text-marine-800">{parish.ville.name}</p>
                      <p className="mt-2 flex items-center gap-2 text-[14px] font-semibold text-marine-900">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${confidenceDotClass[parish.confidence]}`} aria-hidden="true" />
                        {confidenceLabels[parish.confidence]}
                      </p>
                      <p className="text-[14px] tabular-nums text-marine-700">{parish.teamCount > 0 ? plural(parish.teamCount, "équipe") : "Équipes à documenter"}</p>
                    </div>
                    <Notch />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-8 max-w-xl rounded-[24px_24px_24px_8px] bg-sable-100 p-6">
              <h3 className="text-[20px] font-extrabold text-marine-950">Aucune paroisse publiée pour l’instant.</h3>
              <p className="mt-2 text-[17px] leading-relaxed text-marine-800">Aucune paroisse active n’est encore enregistrée pour ce doyenné.</p>
            </div>
          )}

          <aside aria-label="Pour aller plus loin" className="mt-16 grid gap-4 border-t border-marine-900/15 pt-8 lg:grid-cols-12 lg:items-center">
            <p className="max-w-2xl text-[15px] leading-relaxed text-marine-800 lg:col-span-7">Pour le contexte diocésain, consultez les ressources de l’Église locale. Les paroisses affichées ici proviennent du référentiel CV-AV public.</p>
            <div className="flex flex-wrap gap-x-6 gap-y-1 lg:col-span-5 lg:justify-end">
              <a href="https://www.diocesedaloa.net/" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 font-semibold text-marine-900 underline decoration-foulard-500 decoration-2 underline-offset-[6px]">Diocèse de Daloa <ExternalIcon /><span className="sr-only"> (nouvel onglet)</span></a>
              <a href="https://fr.wikipedia.org/wiki/Dioc%C3%A8se_de_Daloa" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 font-semibold text-marine-900 underline decoration-foulard-500 decoration-2 underline-offset-[6px]">Repères encyclopédiques <ExternalIcon /><span className="sr-only"> (nouvel onglet)</span></a>
            </div>
          </aside>
        </section>
      </main>
      <PortalFooter />
    </div>
  );
}
