import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowIcon, ScarfMark, SearchIcon } from "./PortalIcons";

/**
 * Hero « L'album » : grande photo du mouvement, une photo posée de biais et la
 * carte des activités réelles du référentiel. En mobile, la photo suit le titre.
 */
export function LandingHero({ activityTypes }: { activityTypes: string[] }) {
  return (
    <section id="accueil" className="mx-auto grid w-full max-w-[1440px] gap-8 px-4 pb-16 pt-4 sm:px-8 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-x-8 lg:gap-y-0 lg:px-12 lg:pb-24 lg:pt-10">
      <h1 className="text-balance text-[clamp(2.6rem,5.6vw,5.4rem)] font-extrabold leading-[0.98] tracking-[-0.035em] text-marine-950 lg:col-span-5 lg:row-start-1 lg:pt-14">
        Grandir, servir et avancer ensemble.
      </h1>

      <div className="relative order-1 lg:order-none lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1">
        <div className="cadre-foulard apparition-photo relative h-[min(110vw,30rem)] overflow-hidden bg-sable-200 sm:h-[34rem] lg:h-[41rem]">
          <Image
            src="/assets/public/landing/hero-bg.jpeg"
            alt="Un groupe de jeunes CV-AV en uniforme bleu et foulard, réunis avec un prêtre devant une grotte mariale"
            fill
            priority
            fetchPriority="high"
            sizes="(max-width: 1024px) 100vw, 56vw"
            className="object-cover object-[50%_40%]"
          />
        </div>

        <div className="apparition-carte absolute -top-6 right-3 w-[42%] max-w-[15rem] sm:-top-8 lg:-left-16 lg:right-auto lg:top-16 lg:w-56" style={{ "--delai": "0.45s" } as CSSProperties}>
          <div className="photo-inclinee rounded-[20px] bg-sable-50 p-2 shadow-pose">
            <Image
              src="/assets/public/landing/carourssel_2.jpeg"
              alt="Des enfants en uniforme CV-AV, assis, bras tendus pendant un chant gestué"
              width={1280}
              height={960}
              sizes="(max-width: 1024px) 42vw, 224px"
              className="aspect-[4/3] w-full rounded-[14px] object-cover"
            />
          </div>
        </div>

        {activityTypes.length > 0 && (
          <div className="apparition-carte relative -mt-20 ml-auto w-[92%] rounded-[28px_28px_8px_28px] bg-sable-50 p-5 shadow-pose sm:w-[24rem] lg:absolute lg:-bottom-12 lg:right-8 lg:mt-0 lg:p-6" style={{ "--delai": "0.65s" } as CSSProperties}>
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-[19px] font-bold leading-snug text-marine-950">Ce que vivent les équipes</h2>
              <ScarfMark className="h-8 w-12 shrink-0" />
            </div>
            <ul className="mt-4 flex flex-wrap gap-2 text-[14px] font-medium text-marine-950">
              {activityTypes.map((type, index) => (
                <li key={type} className={`rounded-full px-3 py-1.5 ${index % 2 === 0 ? "bg-ciel-200" : "bg-sable-200"}`}>{type}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="order-2 lg:order-none lg:col-span-5 lg:row-start-2">
        <p className="max-w-[34rem] text-[17px] leading-relaxed text-marine-800 sm:text-lg lg:mt-6">
          Le mouvement Cœurs Vaillants – Âmes Vaillantes accompagne les jeunes dans les paroisses du diocèse de Daloa. Découvrez ce que vivent Benjamins, Cadets, Aînés et Meneurs, et trouvez l’équipe la plus proche de chez vous.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/#mouvement" className="inline-flex min-h-[52px] items-center gap-3 rounded-full bg-marine-900 pl-6 pr-2 font-semibold text-sable-50 transition-colors hover:bg-marine-700">
            Découvrir le mouvement
            <span className="grid h-9 w-9 place-items-center rounded-full bg-foulard-500 text-marine-950"><ArrowIcon /></span>
          </Link>
          <Link href="/pre-inscription" className="inline-flex min-h-[52px] items-center rounded-full border-2 border-marine-900/80 px-6 font-semibold text-marine-900 transition-colors hover:bg-marine-900 hover:text-sable-50">
            Demander une adhésion
          </Link>
        </div>
        <form action="/paroisses#liste" method="get" role="search" className="mt-10 max-w-md">
          <label htmlFor="hero-recherche" className="text-[15px] font-semibold text-marine-950">Trouver ma paroisse</label>
          <div className="mt-2 flex items-center gap-2 rounded-[22px] bg-white p-1.5 shadow-pose">
            <input id="hero-recherche" name="q" type="search" autoComplete="off" placeholder="Nom, ville ou doyenné" className="min-h-11 min-w-0 flex-1 bg-transparent px-4 text-base text-marine-950 placeholder:text-marine-700 focus:outline-none" />
            <button type="submit" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-caramel-400 text-marine-950 transition-colors hover:bg-caramel-300" aria-label="Rechercher une paroisse"><SearchIcon /></button>
          </div>
        </form>
      </div>
    </section>
  );
}
