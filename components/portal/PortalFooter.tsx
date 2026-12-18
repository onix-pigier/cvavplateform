import Image from "next/image";
import Link from "next/link";
import { NewsletterForm } from "./NewsletterForm";
import { SocialLinks } from "./SocialLinks";
import { CookieSettingsLink } from "./CookieSettingsLink";

export function PortalFooter() {
  return (
    <footer className="portail bg-marine-950 px-4 py-14 text-[15px] text-ciel-200 sm:px-8">
      <div className="mx-auto grid w-full max-w-[1440px] gap-10 md:grid-cols-2 xl:grid-cols-[1.35fr_0.8fr_0.8fr_1.15fr] xl:gap-12 xl:px-4">
        <div>
          <Link href="/" className="inline-flex min-h-11 items-center gap-3" aria-label="Accueil CV-AV Daloa">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white p-0.5"><Image src="/assets/public/logo.png" alt="" width={64} height={64} className="h-full w-full object-contain" /></span>
            <span>
              <strong className="block text-[17px] font-bold text-sable-50">CV-AV Daloa</strong>
              <span className="text-[13px] text-ciel-200">Diocèse de Daloa</span>
            </span>
          </Link>
          <p className="mt-5 max-w-sm leading-relaxed">Le mouvement Cœurs Vaillants – Âmes Vaillantes dans les paroisses du diocèse de Daloa.</p>
          <SocialLinks />
        </div>
        <nav aria-label="Explorer le portail">
          <p className="font-bold text-sable-50">Explorer</p>
          <div className="mt-3 flex flex-col">
            <Link href="/#mouvement" className="inline-flex min-h-11 items-center hover:text-sable-50">Le mouvement</Link>
            <Link href="/#activites" className="inline-flex min-h-11 items-center hover:text-sable-50">Activités</Link>
            <Link href="/paroisses" className="inline-flex min-h-11 items-center hover:text-sable-50">Annuaire des paroisses</Link>
            <Link href="/pre-inscription" className="inline-flex min-h-11 items-center hover:text-sable-50">Demander une adhésion</Link>
            <Link href="/#contact" className="inline-flex min-h-11 items-center hover:text-sable-50">Nous contacter</Link>
            <Link href="/login" className="inline-flex min-h-11 items-center hover:text-sable-50">Espace membre</Link>
          </div>
        </nav>
        <nav aria-label="Cadre et confiance">
          <p className="font-bold text-sable-50">Cadre et confiance</p>
          <div className="mt-3 flex flex-col">
            <Link href="/legal/confidentialite" className="inline-flex min-h-11 items-center hover:text-sable-50">Confidentialité</Link>
            <Link href="/legal/cgu" className="inline-flex min-h-11 items-center hover:text-sable-50">Conditions d’utilisation</Link>
            <CookieSettingsLink />
          </div>
        </nav>
        <div>
          <p className="font-bold text-sable-50">Recevoir les nouvelles</p>
          <p className="mt-3 leading-relaxed">Les informations utiles du mouvement, sans créer de compte membre.</p>
          <NewsletterForm />
        </div>
      </div>
      <div className="mx-auto mt-12 flex w-full max-w-[1440px] flex-col gap-2 border-t border-ciel-200/20 pt-5 text-[13px] sm:flex-row sm:items-center sm:justify-between xl:px-4">
        <span>© {new Date().getFullYear()} CV-AV, Diocèse de Daloa</span>
        <span>Les données historiques de l’annuaire sont signalées comme telles.</span>
      </div>
    </footer>
  );
}
