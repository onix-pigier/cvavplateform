import Link from "next/link";
import type { Route } from "next";
import type { Headcount } from "@/lib/admin/headcounts";
import { adminHref } from "@/lib/admin/nav";
import { textLinkClass } from "@/components/portal/form-styles";

/** Code du filtre « Sans branche » de la liste des membres. */
export const NO_BRANCH = "SANS";

/** Branches d'un lieu ; « Sans branche » seulement s'il y en a. */
export const headcountBranches = (headcount: Headcount) => [
  ...headcount.branches.map(({ code, name, count }) => ({ code, name, count })),
  ...(headcount.withoutBranch ? [{ code: NO_BRANCH, name: "Sans branche", count: headcount.withoutBranch }] : []),
];

type Assignment = { roleCode: string; scopeId: string | null };

/** Liste des membres réduite à ceux que les effectifs comptent : personne et appartenance actives. */
export const countedMembersHref = (assignment: Assignment, place: { deaneryId?: string; parishId?: string }, branch?: string): Route =>
  adminHref(assignment, "/admin/personnes", { ...place, branch, membership: "ACTIVE", status: "ACTIVE" });

/** Chiffres d'un lieu : le total d'abord, puis chaque branche. Avec `href`, un chiffre mène aux membres comptés. */
export function HeadcountFigures({ headcount, placeName, href, hideTotal = false }: { headcount: Headcount; placeName: string; href?: (branch?: string) => Route; hideTotal?: boolean }) {
  const cell = "flex min-h-14 flex-col justify-center rounded-xl py-1.5";
  const total = <><strong className="text-[38px] font-extrabold leading-none tracking-[-0.03em] tabular-nums text-marine-950">{headcount.total.toLocaleString("fr-FR")}</strong><span className="text-[17px] font-semibold text-marine-950">{headcount.total > 1 ? "membres" : "membre"}</span></>;
  return (
    <div>
      {!hideTotal && <p className="mb-4">{href && headcount.total > 0
        ? <Link href={href()} className="inline-flex min-h-11 items-baseline gap-2 underline decoration-marine-900/30 decoration-2 underline-offset-4 hover:decoration-foulard-500">{total}<span className="sr-only">, {placeName}</span></Link>
        : <span className="inline-flex items-baseline gap-2">{total}</span>}</p>}
      <ul aria-label={`Branches, ${placeName}`} className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-x-1 sm:grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))]">
        {headcountBranches(headcount).map(({ code, name, count }) => {
          const linked = href && count > 0;
          const figures = <><span className="text-[21px] font-extrabold leading-tight tabular-nums text-marine-950">{count.toLocaleString("fr-FR")}</span><span className={`text-[14px] leading-tight sm:text-[15px] ${linked ? textLinkClass : ""}`}>{name}</span></>;
          return <li key={code}>{linked ? <Link href={href(code)} className={`${cell} transition-colors hover:bg-sable-100`}>{figures}<span className="sr-only">, {placeName}</span></Link> : <div className={cell}>{figures}</div>}</li>;
        })}
      </ul>
    </div>
  );
}
