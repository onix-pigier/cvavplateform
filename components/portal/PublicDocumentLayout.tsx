import type { ReactNode } from "react";
import { PortalFooter } from "./PortalFooter";
import { PortalHeader } from "./PortalHeader";

export type DocumentSection = { id: string; title: string; body: ReactNode };

/** Page à lire (confidentialité, conditions) : l'essentiel d'abord, puis les articles avec leur sommaire. */
export function PublicDocumentLayout({ title, intro, essentials, sections, updated }: { title: string; intro: string; essentials: { title: string; text: string }[]; sections: DocumentSection[]; updated: string }) {
  return (
    <div className="portail min-h-screen">
      <PortalHeader />
      <main>
        <div className="mx-auto w-full max-w-[1440px] px-4 pt-10 sm:px-8 lg:px-12 lg:pt-16">
          <h1 className="max-w-[18ch] text-balance text-[clamp(2.4rem,5vw,4.25rem)] font-extrabold leading-[1] tracking-[-0.035em] text-marine-950">{title}</h1>
          <p className="mt-5 max-w-[36rem] text-[17px] leading-relaxed text-marine-800">{intro}</p>
          <section aria-label="L’essentiel" className="forme-a mt-9 bg-marine-900 p-6 text-sable-50 shadow-pose sm:p-10">
            <h2 className="text-[clamp(1.5rem,2.4vw,2rem)] font-extrabold leading-tight tracking-[-0.03em]">L’essentiel</h2>
            <ul className="mt-6 grid gap-x-10 gap-y-7 sm:grid-cols-2 xl:grid-cols-4">{essentials.map((item) => (
              <li key={item.title}><p className="text-[19px] font-extrabold leading-snug">{item.title}</p><p className="mt-2 text-[15px] leading-6 text-ciel-200">{item.text}</p></li>
            ))}</ul>
          </section>
        </div>

        <div className="mx-auto grid w-full max-w-[1440px] gap-10 px-4 pb-20 pt-12 sm:px-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-16 lg:px-12 lg:pt-16">
          <nav aria-label="Sommaire" className="self-start lg:sticky lg:top-28">
            <p className="text-[17px] font-bold text-marine-950">Sur cette page</p>
            <ul className="mt-2">{sections.map((section) => <li key={section.id}><a href={`#${section.id}`} className="inline-flex min-h-11 items-center text-[15px] font-medium leading-snug text-marine-900 underline-offset-4 hover:underline">{section.title}</a></li>)}</ul>
          </nav>
          <div className="max-w-[42rem]">
            {sections.map((section) => (
              <section key={section.id} id={section.id} aria-labelledby={`${section.id}-titre`} className="scroll-mt-24 border-t border-marine-900/15 py-8 first:border-t-0 first:pt-0">
                <h2 id={`${section.id}-titre`} className="text-balance text-[26px] font-extrabold leading-tight tracking-[-0.025em] text-marine-950">{section.title}</h2>
                <div className="mt-3 grid gap-3 text-[17px] leading-relaxed text-marine-800 [&_a]:font-semibold [&_a]:text-marine-950 [&_a]:underline [&_a]:decoration-2 [&_a]:underline-offset-4 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:grid [&_ul]:gap-1.5">{section.body}</div>
              </section>
            ))}
            <p className="border-t border-marine-900/15 pt-6 text-[15px] text-marine-700">Mise à jour : {updated}.</p>
          </div>
        </div>
      </main>
      <PortalFooter />
    </div>
  );
}
