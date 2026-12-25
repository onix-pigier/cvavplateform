import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PortalFooter, PortalHeader } from "@/components/portal";
import { PreRegistrationForm } from "@/components/registration/PreRegistrationForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Demander à rejoindre le CV-AV | Diocèse de Daloa",
  description: "Déposez une pré-inscription ou une demande de changement de paroisse vers une paroisse du diocèse de Daloa.",
};

// Les étapes reprennent le fonctionnement réel du parcours : aucun compte
// n'est créé avant l'approbation de la paroisse.
const steps = [
  ["Vous envoyez cette demande.", "Elle n’active aucun compte."],
  ["Un responsable de la paroisse la vérifie.", "Il contrôle les informations et le rattachement ; le diocèse intervient si un changement de paroisse doit être confirmé."],
  ["Le compte personnel est créé après approbation.", "Avant cette approbation, aucun accès à l’espace membre n’existe."],
] as const;

export default async function PreRegistrationPage({ searchParams }: { searchParams: Promise<{ paroisse?: string | string[]; doyenne?: string | string[] }> }) {
  const { paroisse, doyenne } = await searchParams;
  const deaneries = await prisma.doyenne.findMany({
    where: { paroisses: { some: { isActive: true } } }, orderBy: { name: "asc" },
    select: { id: true, name: true, paroisses: { where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, ville: { select: { name: true } } } } },
  });
  return (
    <div className="portail flex min-h-screen flex-col overflow-x-clip">
      <PortalHeader />
      <main className="flex-1">
        <div className="mx-auto grid w-full max-w-[1440px] gap-10 px-4 pb-16 pt-8 sm:px-8 lg:grid-cols-12 lg:gap-8 lg:px-12 lg:pb-24 lg:pt-14">
          <header className="lg:col-span-4">
            <h1 className="text-balance text-[clamp(2.2rem,4vw,3.5rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950">Demander à rejoindre le mouvement</h1>
            <p className="mt-5 max-w-md text-[17px] leading-relaxed text-marine-800">Pour un jeune ou pour vous-même, vers l’une des paroisses du diocèse de Daloa. Une demande de changement de paroisse se fait ici aussi.</p>
            <ol className="mt-8 border-t-2 border-marine-900" aria-label="Après l’envoi">
              {steps.map(([title, text], index) => (
                <li key={title} className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-3 border-b border-marine-900/15 py-4">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-ciel-200 font-extrabold tabular-nums text-marine-950" aria-hidden="true">{index + 1}</span>
                  <span>
                    <strong className="block text-[16px] font-bold leading-snug text-marine-950">{title}</strong>
                    <span className="mt-1 block text-[15px] leading-snug text-marine-800">{text}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="relative mt-8 hidden aspect-[4/3] overflow-hidden rounded-[8px_32px_32px_32px] bg-sable-200 lg:block">
              <Image src="/assets/public/landing/carourssel_3.jpeg" alt="Des jeunes CV-AV en uniforme, assis autour d’une table de travail" fill sizes="30vw" className="object-cover" />
            </div>
          </header>

          <div className="lg:col-span-7 lg:col-start-6">
            {deaneries.length === 0 ? (
              <div className="rounded-[24px_24px_24px_8px] bg-sable-100 p-6 text-[17px] leading-relaxed text-marine-800">
                <p>Aucune paroisse n’est disponible pour le moment. Contactez le secrétariat diocésain.</p>
                <Link href="/#contact" className="mt-4 inline-flex min-h-11 items-center font-semibold text-marine-900 underline decoration-foulard-500 decoration-2 underline-offset-[6px]">Nous écrire</Link>
              </div>
            ) : <PreRegistrationForm turnstileSiteKey={process.env.TURNSTILE_SITE_KEY} deaneries={deaneries} parishId={typeof paroisse === "string" ? paroisse : undefined} deaneryId={typeof doyenne === "string" ? doyenne : undefined} />}
          </div>
        </div>
      </main>
      <PortalFooter />
    </div>
  );
}
