import Image from "next/image";
import type { PublicPageContent } from "@/modules/organisation/public-page";
import { initials } from "@/lib/portal/directory";

const heading = "text-balance text-[clamp(2rem,3.6vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950";
const section = "mx-auto w-full max-w-[1440px] px-4 py-16 sm:px-8 lg:px-12 lg:py-24";
const link = "font-semibold text-marine-900 underline decoration-foulard-500 decoration-2 underline-offset-[5px]";

/** Présentation, rencontres et contact, tels que le lieu les a écrits. Rien ne s'affiche sans eux. */
export function PlacePresentation({ page, title, address }: { page: PublicPageContent; title: string; address?: string | null }) {
  const facts = [
    page.meetings && { label: "Rencontres", value: <span className="whitespace-pre-line">{page.meetings}</span> },
    page.phone && { label: "Téléphone", value: <a className={link} href={`tel:${page.phone.replace(/[^+0-9]/g, "")}`}>{page.phone}</a> },
    page.email && { label: "E-mail", value: <a className={link} href={`mailto:${page.email}`}>{page.email}</a> },
    address && { label: "Adresse", value: address },
  ].filter((fact) => typeof fact === "object" && fact !== null);
  if (!page.presentation && !facts.length) return null;
  return (
    <section aria-labelledby="presentation-titre" className={`${section} grid gap-8 lg:grid-cols-12`}>
      <div className="lg:col-span-7">
        <h2 id="presentation-titre" className={heading}>{page.presentation ? title : "Nous joindre."}</h2>
        {page.presentation && <p className="mt-6 max-w-2xl whitespace-pre-line break-words text-[18px] leading-relaxed text-marine-800">{page.presentation}</p>}
      </div>
      {facts.length > 0 && (
        <dl className="grid content-start gap-5 self-start rounded-[28px_28px_28px_8px] bg-sable-100 p-6 sm:p-8 lg:col-span-4 lg:col-start-9">
          {facts.map((fact) => <div key={fact.label}><dt className="text-[14px] text-marine-700">{fact.label}</dt><dd className="mt-0.5 break-words text-[17px] font-semibold leading-snug text-marine-950">{fact.value}</dd></div>)}
        </dl>
      )}
    </section>
  );
}

const shapes = ["rounded-[28px_28px_28px_8px]", "rounded-[8px_28px_28px_28px]", "rounded-[28px_8px_28px_28px]", "rounded-[28px_28px_8px_28px]"];
const grounds = ["bg-ciel-200", "bg-caramel-300", "bg-sable-200"];

/** Équipe de responsables : photo de groupe, puis chacun avec son portrait, ou ses initiales. */
export function PlaceLeaders({ page, title, intro }: { page: PublicPageContent; title: string; intro?: string }) {
  if (!page.leaders.length && !page.teamPhoto) return null;
  return (
    <section id="responsables" aria-labelledby="responsables-titre" className={`${section} scroll-mt-20`}>
      <div className="grid gap-4 lg:grid-cols-12 lg:items-end">
        <h2 id="responsables-titre" className={`${heading} lg:col-span-7`}>{title}</h2>
        {intro && <p className="max-w-md text-[17px] leading-relaxed text-marine-800 lg:col-span-4 lg:col-start-9">{intro}</p>}
      </div>
      {/* unoptimized : déjà réduites par le serveur ; sans copie, une photo retirée disparaît vraiment. */}
      {page.teamPhoto && <div className="relative mt-10 aspect-[4/3] overflow-hidden rounded-[32px_32px_32px_8px] bg-sable-200 sm:aspect-[2/1]"><Image src={page.teamPhoto} alt="L’équipe de responsables, en groupe" fill unoptimized className="object-cover" /></div>}
      {page.leaders.length > 0 && (
        <ul className="mt-10 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-4">
          {page.leaders.map((leader, index) => (
            <li key={leader.id} className="min-w-0">
              <div className={`relative grid aspect-square place-items-center overflow-hidden ${shapes[index % shapes.length]} ${grounds[index % grounds.length]}`}>
                {leader.photo
                  ? <Image src={leader.photo} alt={`Portrait de ${leader.name}`} fill unoptimized className="object-cover" />
                  : <span aria-hidden="true" className="text-[clamp(2.5rem,6vw,4.5rem)] font-extrabold tracking-[-0.04em] text-marine-950">{initials(leader.name)}</span>}
              </div>
              <h3 className="mt-4 break-words text-[18px] font-extrabold leading-tight text-marine-950">{leader.name}</h3>
              <p className="mt-1 break-words text-[15px] leading-snug text-marine-800">{leader.role}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
