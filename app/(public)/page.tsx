import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import {
  ActivityTicker,
  DeaneryBento,
  LandingHero,
  PortalFooter,
  PortalHeader,
  PublicContact,
} from "@/components/portal";
import { ArrowIcon } from "@/components/portal/PortalIcons";
import { PlaceLeaders, PlacePresentation } from "@/components/portal/PlacePublicPage";
import { DALOA_DIOCESE_ID, getPublicDirectorySummary } from "@/modules/organisation/public";
import { getPublicPage } from "@/modules/organisation/public-page";
import { getPublicActivityTypes } from "@/modules/activities/public";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "CV-AV Daloa | Grandir, servir et avancer ensemble",
  description: "Découvrez le mouvement Cœurs Vaillants – Âmes Vaillantes, retrouvez les paroisses du diocèse de Daloa et contactez une équipe près de chez vous.",
};

const faqs = [
  ["À qui s’adresse le mouvement CV-AV ?", "Le mouvement Cœurs Vaillants – Âmes Vaillantes accompagne les jeunes dans les paroisses du diocèse de Daloa. Les informations propres à chaque paroisse sont indiquées dans l’annuaire."],
  ["Comment trouver une paroisse ?", "Recherchez son nom, sa ville ou son doyenné dans l’annuaire. Chaque fiche indique aussi le niveau de documentation disponible."],
  ["Comment puis-je rejoindre le mouvement CV-AV ?", "Cliquez sur « Demander une adhésion » pour remplir le formulaire de pré-inscription en ligne. Votre dossier sera transmis au bureau de votre paroisse pour examen. La pré-inscription ne crée pas automatiquement un compte."],
  ["Qui peut voir les informations de mon compte ?", "Les comptes sont personnels et les informations privées ne sont pas publiées dans l’annuaire. Les accès des responsables sont limités à leur rôle et à leur périmètre."],
];

// Branches du parcours militant. Les tranches d'âge restent privées.
const branches = [
  { name: "Benjamin", text: "Un premier parcours au sein du mouvement.", tone: "bg-ciel-300", height: "sm:min-h-40" },
  { name: "Cadet", text: "Un chemin qui prend de l’ampleur avec le groupe.", tone: "bg-ciel-200", height: "sm:min-h-48" },
  { name: "Aîné", text: "Une place active dans la vie et le service.", tone: "bg-caramel-300", height: "sm:min-h-56" },
  { name: "Meneur", text: "Un parcours distinct des fonctions de responsable.", tone: "bg-foulard-500", height: "sm:min-h-64" },
];

export default async function LandingPage() {
  const [summary, activityTypes, diocese] = await Promise.all([getPublicDirectorySummary(), getPublicActivityTypes(), getPublicPage("DIOCESE", DALOA_DIOCESE_ID)]);

  return (
    <div className="portail min-h-screen overflow-x-clip">
      <PortalHeader />
      <main>
        <LandingHero activityTypes={activityTypes} />
        <ActivityTicker types={activityTypes} />

        <section id="mouvement" className="scroll-mt-20 bg-marine-900 text-sable-50">
          <div className="mx-auto w-full max-w-[1440px] px-4 py-16 sm:px-8 lg:px-12 lg:py-24">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
              <h2 className="text-balance text-[clamp(2rem,3.6vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.03em] lg:col-span-6">Du premier pas au rôle de meneur.</h2>
              <p className="max-w-xl text-[17px] leading-relaxed text-ciel-200 lg:col-span-5 lg:col-start-8">Chaque jeune avance de branche en branche. Le grade est un repère de parcours : il ne se confond pas avec les fonctions de responsable et ne donne pas, à lui seul, d’accès d’administration.</p>
            </div>
            <ol className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:items-end sm:gap-2" aria-label="Branches du mouvement">
              {branches.map((branch, index) => (
                <li key={branch.name} className={`flex flex-col justify-end p-5 text-marine-950 ${branch.tone} ${branch.height} ${index === 0 ? "rounded-[24px_8px_8px_24px]" : index === branches.length - 1 ? "rounded-[8px_24px_24px_8px]" : "rounded-[8px]"}`}>
                  <h3 className="text-2xl font-extrabold">{branch.name}</h3>
                  <p className="mt-1 text-[15px] font-medium leading-snug">{branch.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="activites" className="scroll-mt-20 mx-auto grid w-full max-w-[1440px] gap-8 px-4 py-16 sm:px-8 lg:grid-cols-12 lg:items-center lg:gap-8 lg:px-12 lg:py-24">
          <div className="lg:col-span-4">
            <h2 className="text-balance text-[clamp(2rem,3.6vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950">Des souvenirs à partager.</h2>
            <p className="mt-5 max-w-md text-[17px] leading-relaxed text-marine-800">Quelques images des activités et rencontres du mouvement dans le diocèse de Daloa.</p>
            <Link href="/pre-inscription" className="mt-8 inline-flex min-h-[52px] items-center gap-3 rounded-full bg-marine-900 pl-6 pr-2 font-semibold text-sable-50 transition-colors hover:bg-marine-700">
              Rejoindre une équipe
              <span className="grid h-9 w-9 place-items-center rounded-full bg-foulard-500 text-marine-950"><ArrowIcon /></span>
            </Link>
          </div>
          <div className="grid grid-cols-[1.45fr_1fr] items-end gap-3 sm:gap-4 lg:col-span-8">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[32px_32px_32px_8px] bg-sable-200">
              <Image src="/assets/public/landing/carourssel_1.jpeg" alt="Des jeunes CV-AV en uniforme et foulard, rassemblés en plein air" fill sizes="(max-width: 1024px) 58vw, 38vw" className="object-cover" />
            </div>
            <div className="relative aspect-[3/4] overflow-hidden rounded-[8px_32px_32px_32px] bg-sable-200">
              <Image src="/assets/public/landing/carourssel_3.jpeg" alt="Des jeunes CV-AV en uniforme, assis autour d’une table de travail" fill sizes="(max-width: 1024px) 40vw, 26vw" className="object-cover" />
            </div>
          </div>
        </section>

        <section id="territoire" aria-label="Annuaire des doyennés" className="scroll-mt-20 mx-auto w-full max-w-[1440px] px-4 pb-16 sm:px-8 lg:px-12 lg:pb-24">
          <DeaneryBento summary={summary} showDirectoryLink />
        </section>

        <PlacePresentation page={diocese} title="Le mouvement dans le diocèse." />
        <PlaceLeaders page={diocese} title="Celles et ceux qui animent le mouvement." intro="L’équipe diocésaine du CV-AV." />

        <section id="faq" className="scroll-mt-20 border-t border-marine-900/10">
          <div className="mx-auto grid w-full max-w-[1440px] gap-10 px-4 py-16 sm:px-8 lg:grid-cols-12 lg:gap-8 lg:px-12 lg:py-24">
            <div className="lg:col-span-4">
              <h2 className="text-balance text-[clamp(2rem,3.6vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950">Avant de nous écrire.</h2>
              <p className="mt-5 max-w-md text-[17px] leading-relaxed text-marine-800">Les repères essentiels pour les familles, les jeunes et les responsables.</p>
            </div>
            <div className="border-t-2 border-marine-900 lg:col-span-7 lg:col-start-6">
              {faqs.map(([question, answer]) => (
                <details key={question} className="group border-b border-marine-900/15">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-4 text-[18px] font-bold text-marine-950 marker:hidden [&::-webkit-details-marker]:hidden">
                    <span>{question}</span>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sable-100 text-marine-950 transition-transform duration-300 group-open:rotate-45" aria-hidden="true">
                      <svg viewBox="0 0 24 24" className="h-5 w-5"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                    </span>
                  </summary>
                  <p className="max-w-2xl pb-6 pr-12 text-[17px] leading-relaxed text-marine-800">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="contact" className="scroll-mt-20 bg-sable-100">
          <div className="mx-auto grid w-full max-w-[1440px] gap-10 px-4 py-16 sm:px-8 lg:grid-cols-12 lg:gap-8 lg:px-12 lg:py-24">
            <div className="lg:col-span-4">
              <h2 className="text-balance text-[clamp(2rem,3.6vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950">Votre prochaine étape commence ici.</h2>
              <p className="mt-5 max-w-md text-[17px] leading-relaxed text-marine-800">Une question sur le mouvement, une paroisse ou une demande pour rejoindre une équipe ? Écrivez-nous, sans créer de compte membre.</p>
              <p className="mt-6 max-w-md rounded-[20px_20px_20px_6px] bg-sable-50 p-4 text-[15px] leading-relaxed text-marine-800">Votre message est transmis au responsable concerné. Les coordonnées privées ne sont pas affichées dans l’annuaire.</p>
            </div>
            <div className="rounded-[32px_32px_8px_32px] bg-white p-5 shadow-pose sm:p-8 lg:col-span-7 lg:col-start-6">
              <PublicContact turnstileSiteKey={process.env.TURNSTILE_SITE_KEY} />
            </div>
          </div>
        </section>
      </main>
      <PortalFooter />
    </div>
  );
}
