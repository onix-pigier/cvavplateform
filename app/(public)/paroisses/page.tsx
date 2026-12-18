import Link from "next/link";
import type { Metadata } from "next";
import { DeaneryBento, PortalFooter, PortalHeader } from "@/components/portal";
import { confidenceDotClass, confidenceLabels } from "@/components/portal/ConfidenceBadge";
import { ArrowIcon } from "@/components/portal/PortalIcons";
import { getPublicDirectoryIndex } from "@/modules/organisation/public";
import { matchesDirectoryQuery, summarizeDirectory } from "@/lib/portal/directory";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Annuaire des paroisses | CV-AV Daloa",
  description: "Recherchez les doyennés et paroisses du diocèse de Daloa et consultez le niveau de vérification de chaque paroisse.",
};
type SearchParams = Promise<{ q?: string; doyenneId?: string }>;

function plural(count: number, word: string) {
  return `${count} ${word}${count > 1 ? "s" : ""}`;
}

export default async function ParoissesPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const directory = await getPublicDirectoryIndex();
  const summary = summarizeDirectory(directory);
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const selectedDoyenne = directory.find((doyenne) => doyenne.id === params.doyenneId) ?? null;
  const groups = directory
    .filter((doyenne) => !selectedDoyenne || doyenne.id === selectedDoyenne.id)
    .map((doyenne) => ({
      ...doyenne,
      visibleParishes: doyenne.paroisses.filter((parish) => matchesDirectoryQuery(query, { parish: parish.name, ville: parish.ville.name, doyenne: doyenne.name })),
    }))
    .filter((doyenne) => doyenne.visibleParishes.length > 0);
  const resultCount = groups.reduce((sum, doyenne) => sum + doyenne.visibleParishes.length, 0);
  const filtered = Boolean(query || selectedDoyenne);

  return (
    <div className="portail flex min-h-screen flex-col overflow-x-clip">
      <PortalHeader current="paroisses" />
      <main className="flex-1">
        <div className="mx-auto w-full max-w-[1440px] px-4 pt-4 sm:px-8 lg:px-12 lg:pt-8">
          <DeaneryBento key={query} summary={summary} headingLevel={1} initialQuery={query} />
        </div>

        <section id="liste" aria-labelledby="liste-titre" className="scroll-mt-20 mx-auto w-full max-w-[1440px] px-4 py-16 sm:px-8 lg:px-12 lg:py-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="liste-titre" className="text-balance text-[clamp(2rem,3.6vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950">
                {query ? `Paroisses pour « ${query} »` : selectedDoyenne ? selectedDoyenne.name : "Toutes les paroisses"}
              </h2>
              <p className="mt-3 text-[17px] tabular-nums text-marine-800" aria-live="polite">
                {resultCount > 0 ? `${plural(resultCount, "paroisse")} dans ${plural(groups.length, "doyenné")}` : "Aucune paroisse ne correspond."}
              </p>
            </div>
            {filtered && (
              <Link href="/paroisses#liste" className="inline-flex min-h-11 items-center rounded-full border-2 border-marine-900/80 px-5 font-semibold text-marine-900 transition-colors hover:bg-marine-900 hover:text-sable-50">
                Afficher toutes les paroisses
              </Link>
            )}
          </div>

          {directory.length === 0 && (
            <p className="mt-10 max-w-xl rounded-[24px_24px_24px_8px] bg-sable-100 p-6 text-[17px] leading-relaxed">L’annuaire n’est pas encore publié. Pour trouver une équipe, écrivez-nous depuis la page d’accueil.</p>
          )}

          {directory.length > 0 && resultCount === 0 && (
            <div className="mt-10 max-w-xl rounded-[24px_24px_24px_8px] bg-sable-100 p-6">
              <p className="text-[17px] leading-relaxed">Essayez le nom de la ville, une autre orthographe ou le nom du doyenné.</p>
              <Link href="/paroisses#liste" className="mt-4 inline-flex min-h-11 items-center gap-2 font-semibold underline decoration-foulard-500 decoration-2 underline-offset-[6px]">Afficher tout l’annuaire <ArrowIcon className="h-4 w-4" /></Link>
            </div>
          )}

          <div className="mt-6">
            {groups.map((doyenne) => (
              <section key={doyenne.id} aria-labelledby={`groupe-${doyenne.id}`} className="pt-10">
                <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b-2 border-marine-900 pb-3">
                  <h3 id={`groupe-${doyenne.id}`} className="text-[22px] font-extrabold leading-tight text-marine-950 sm:text-[26px]">
                    {doyenne.name} <span className="text-[17px] font-medium tabular-nums text-marine-700">· {plural(doyenne.visibleParishes.length, "paroisse")}</span>
                  </h3>
                  <Link href={`/doyennes/${encodeURIComponent(doyenne.id)}`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-marine-900 underline-offset-[6px] hover:underline">
                    Fiche du doyenné <ArrowIcon className="h-4 w-4" />
                  </Link>
                </div>
                <ul>
                  {doyenne.visibleParishes.map((parish) => (
                    <li key={parish.id}>
                      <Link
                        href={`/paroisses/${encodeURIComponent(parish.id)}`}
                        className="group grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-marine-900/15 py-3 transition-colors hover:bg-sable-100 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.7fr)_minmax(0,1fr)_auto] sm:px-2"
                      >
                        <span className="text-[17px] font-bold text-marine-950 group-hover:underline group-hover:decoration-foulard-500 group-hover:decoration-2 group-hover:underline-offset-4">{parish.name}</span>
                        <span className="col-start-1 row-start-2 text-[15px] text-marine-800 sm:col-start-auto sm:row-start-auto">
                          {parish.ville.name}
                          <span className="sm:hidden"> · {confidenceLabels[parish.confidence]}</span>
                        </span>
                        <span className="hidden items-center gap-2 text-[15px] text-marine-800 sm:flex">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${confidenceDotClass[parish.confidence]}`} aria-hidden="true" />
                          {confidenceLabels[parish.confidence]}
                        </span>
                        <span className="col-start-2 row-span-2 row-start-1 grid h-11 w-11 place-items-center rounded-full bg-sable-100 text-marine-950 transition-colors group-hover:bg-foulard-500 sm:col-start-auto sm:row-span-1 sm:row-start-auto" aria-hidden="true">
                          <ArrowIcon />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </section>
      </main>
      <PortalFooter />
    </div>
  );
}
