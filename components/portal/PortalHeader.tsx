import Link from "next/link";
import Image from "next/image";
import { MenuIcon } from "./PortalIcons";

const links = [
  { href: "/#mouvement", label: "Le mouvement", key: "mouvement" },
  { href: "/#activites", label: "Activités", key: "activites" },
  { href: "/paroisses", label: "Paroisses", key: "paroisses" },
  { href: "/#faq", label: "Questions", key: "faq" },
  { href: "/#contact", label: "Contact", key: "contact" },
] as const;

type Section = (typeof links)[number]["key"];

/**
 * En-tête commun du portail public. Le menu repose sur <details> : il
 * fonctionne sans JavaScript. Sous 640 px, « Espace membre » passe dans le menu.
 */
export function PortalHeader({ current }: { current?: Section }) {
  return (
    <header className="portail sticky top-0 z-40 border-b border-marine-900/10 bg-sable-50">
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-8 lg:px-12">
        <Link href="/" className="flex min-h-11 min-w-0 items-center gap-3" aria-label="Accueil CV-AV Daloa">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white p-0.5 shadow-pose">
            <Image src="/assets/public/logo.png" alt="" width={48} height={48} className="h-full w-full object-contain" loading="eager" />
          </span>
          <span className="leading-tight">
            <span className="block whitespace-nowrap text-[17px] font-bold text-marine-950">CV-AV Daloa</span>
            <span className="hidden text-[13px] text-marine-700 sm:block">Diocèse de Daloa</span>
          </span>
        </Link>

        <nav className="flex items-center gap-1 text-[15px] font-medium" aria-label="Navigation principale">
          {links.map((link) => (
            <Link
              key={link.key}
              href={link.href}
              aria-current={current === link.key ? "page" : undefined}
              className={`hidden min-h-11 items-center rounded-full px-4 text-marine-900 transition-colors hover:bg-sable-100 lg:inline-flex ${current === link.key ? "bg-sable-100" : ""}`}
            >
              {link.label}
            </Link>
          ))}
          <details className="group relative lg:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border border-marine-900/20 px-4 font-semibold text-marine-900 marker:hidden hover:bg-sable-100 [&::-webkit-details-marker]:hidden">
              <MenuIcon />
              Menu
            </summary>
            <div className="absolute right-0 top-[calc(100%+0.5rem)] z-50 grid min-w-56 gap-1 rounded-[24px_8px_24px_24px] bg-sable-50 p-2 shadow-pose ring-1 ring-marine-900/10">
              {links.map((link) => (
                <Link key={link.key} href={link.href} aria-current={current === link.key ? "page" : undefined} className="flex min-h-11 items-center rounded-2xl px-4 text-marine-900 hover:bg-sable-100">
                  {link.label}
                </Link>
              ))}
              <Link href="/login" className="mt-1 flex min-h-11 items-center rounded-2xl bg-marine-900 px-4 font-semibold text-sable-50 hover:bg-marine-700 sm:hidden">
                Espace membre
              </Link>
            </div>
          </details>
          <Link href="/login" className="ml-1 hidden min-h-11 items-center whitespace-nowrap rounded-full bg-marine-900 px-4 font-semibold text-sable-50 transition-colors hover:bg-marine-700 sm:inline-flex">
            Espace membre
          </Link>
        </nav>
      </div>
    </header>
  );
}
