import Image from "next/image";
import Link from "next/link";
import { PublicPhoto } from "@/components/portal/PublicPhoto";
import { ScarfPoint } from "@/components/portal/PortalIcons";

/**
 * Cadre commun des pages d'accès, dans la charte du portail (DESIGN.md) :
 * fond sable, encre marine, accent foulard. Avec `photo`, la page est en deux
 * colonnes (formulaire, puis photo dans le cadre foulard avec sa carte posée).
 */
export function AuthFrame({ children, photo = false }: { children: React.ReactNode; photo?: boolean }) {
  return <main className="portail min-h-screen">
    <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
      <Link href="/" aria-label="Accueil CV-AV Daloa" className="inline-flex min-h-12 items-center gap-3 rounded-2xl">
        <Image src="/assets/public/logo.png" alt="" width={44} height={44} className="h-11 w-11 rounded-xl object-contain" />
        <span className="leading-tight"><strong className="block text-[17px] font-extrabold text-marine-950">CV-AV Daloa</strong><span className="text-[13px] font-medium text-marine-700">Diocèse de Daloa</span></span>
      </Link>
      <Link href="/" className="hidden min-h-11 items-center rounded-full px-4 text-[15px] font-semibold text-marine-900 hover:bg-sable-100 sm:inline-flex">Retour au portail</Link>
    </header>

    {photo
      ? <div className="mx-auto grid max-w-6xl gap-10 px-5 pb-12 pt-2 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-16 lg:pb-16">
        <section className="w-full max-w-md lg:max-w-none">{children}</section>
        <aside className="relative hidden lg:block" aria-label="Le mouvement CV-AV">
          <div className="cadre-foulard relative aspect-[4/5] overflow-hidden bg-sable-200 shadow-pose">
            <PublicPhoto src="/assets/public/formualire/login.jpeg" alt="Un membre du mouvement CV-AV en tenue, foulard au cou" label="Photo du mouvement indisponible" placeholderPosition="center" className="h-full w-full" sizes="(max-width: 1023px) 0px, 48vw" priority backgroundClassName="bg-sable-200" />
          </div>
          <div className="absolute -bottom-6 -left-6 max-w-[19rem] rounded-[24px_24px_24px_8px] bg-marine-900 p-6 text-sable-50 shadow-pose">
            <ScarfPoint className="h-5 w-6 text-foulard-500" />
            <p className="mt-3 text-[22px] font-extrabold leading-tight text-balance">Grandir, servir et avancer ensemble.</p>
            <p className="mt-2 text-[15px] leading-6 text-ciel-200">Chaque espace ne montre que ce que votre rôle permet.</p>
          </div>
        </aside>
      </div>
      : <div className="mx-auto max-w-lg px-5 pb-12 pt-4 sm:px-8">
        <section className="rounded-[28px_28px_8px_28px] bg-white/70 p-6 shadow-pose sm:p-8">{children}</section>
      </div>}
  </main>;
}

/** Titre de page d'accès (800, marine, pas de sur-titre). */
export function AuthTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="text-[clamp(2rem,4.4vw,3rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950 text-balance">{children}</h1>;
}

/** Message d'erreur global, lu par les lecteurs d'écran. */
export function AuthAlert({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="rounded-2xl border-2 border-laterite-700/30 bg-sable-100 px-4 py-3 text-[15px] font-medium leading-6 text-laterite-700">{children}</p>;
}
