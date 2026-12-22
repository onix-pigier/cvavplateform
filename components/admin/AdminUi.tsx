import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { secondaryButtonClass } from "@/components/portal/form-styles";

/** En-tête d'une page du panel : retour facultatif, titre, une phrase, action principale. */
export function PageHeader({ title, intro, back, action, children }: { title: string; intro?: ReactNode; back?: { href: Route; label: string }; action?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 lg:mb-8">
      {back && <Link href={back.href} className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-full text-[15px] font-semibold text-marine-950 underline-offset-4 hover:underline"><AdminIcon name="back" />{back.label}</Link>}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-balance break-words text-[30px] font-extrabold leading-[1.05] tracking-[-0.03em] text-marine-950 sm:text-[38px]">{title}</h1>
          {intro && <p className="mt-2 max-w-2xl text-[15px] leading-6 text-marine-900">{intro}</p>}
        </div>
        {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
      </div>
      {children}
    </header>
  );
}

/** Bloc principal : un coin presque droit, ombre posée. `flush` laisse les lignes aller au bord. */
export function Panel({ title, id, intro, action, shape = "a", flush = false, className = "", children }: { title?: ReactNode; id?: string; intro?: ReactNode; action?: ReactNode; shape?: "a" | "b" | "c" | "d"; flush?: boolean; className?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={title && id ? id : undefined} className={`forme-${shape} min-w-0 overflow-hidden bg-white/70 shadow-pose ${className}`}>
      {title && (
        <div className={`flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-7 sm:pt-6 ${flush ? "pb-4" : ""}`}>
          <div className="min-w-0"><h2 id={id} className="text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-marine-950">{title}</h2>{intro && <p className="mt-1 max-w-2xl text-[15px] leading-6 text-marine-900">{intro}</p>}</div>
          {action}
        </div>
      )}
      {flush ? children : <div className={`px-5 pb-5 sm:px-7 sm:pb-7 ${title ? "pt-4" : "pt-5 sm:pt-7"}`}>{children}</div>}
    </section>
  );
}

/** Lignes d'une liste, posées dans un Panel `flush`. */
export const rowListClass = "divide-y divide-marine-900/10 border-t border-marine-900/10 first:border-t-0";
export const rowClass = "px-5 py-4 sm:px-7";

/** Liste vide : ce qu'il se passe, puis quoi faire ensuite. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-5 py-8 sm:px-7">
      <p className="text-[17px] font-bold text-marine-950">{title}</p>
      {children && <div className="mt-1 max-w-xl text-[15px] leading-6 text-marine-900">{children}</div>}
      {action && <div className="mt-4 flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

/** Message de page ou de formulaire. Une erreur est annoncée, une réussite aussi. */
export function Notice({ tone = "info", children, className = "" }: { tone?: "info" | "error" | "success"; children: ReactNode; className?: string }) {
  const tones = { info: "bg-ciel-100 text-marine-950", error: "border-2 border-laterite-700/40 bg-sable-100 text-laterite-800", success: "bg-feuille-700 text-sable-50" };
  return <div role={tone === "error" ? "alert" : tone === "success" ? "status" : undefined} className={`rounded-2xl px-4 py-3 text-[15px] font-medium leading-6 ${tones[tone]} ${className}`}>{children}</div>;
}

/** Action repliée : le formulaire n'apparaît que si on en a besoin. Fonctionne sans JavaScript. */
export function Disclosure({ label, children, open }: { label: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group">
      <summary className={`${secondaryButtonClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}><AdminIcon name="chevron" className="h-5 w-5 transition-transform group-open:rotate-180" />{label}</summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}

/** Une information de fiche : intitulé, valeur. */
export function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div className={className}><dt className="text-[14px] text-marine-700">{label}</dt><dd className="mt-0.5 break-words text-[15px] font-semibold leading-6 text-marine-950">{children}</dd></div>;
}

export function Pagination({ page, pageCount, href }: { page: number; pageCount: number; href: (page: number) => Route }) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-marine-900/10 px-5 py-4 sm:px-7">
      <p className="text-[15px] tabular-nums text-marine-900">Page {page} sur {pageCount}</p>
      <div className="flex gap-2">
        {page > 1 && <Link href={href(page - 1)} className={secondaryButtonClass}>Précédent</Link>}
        {page < pageCount && <Link href={href(page + 1)} className={secondaryButtonClass}>Suivant</Link>}
      </div>
    </nav>
  );
}

/** Rôle et lieu en cours, pour les formulaires GET et POST. */
export function ScopeInputs({ assignment }: { assignment: { roleCode: string; scopeId: string | null } }) {
  return <><input type="hidden" name="role" value={assignment.roleCode} /><input type="hidden" name="scopeId" value={assignment.scopeId ?? ""} /></>;
}
