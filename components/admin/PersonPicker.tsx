import Link from "next/link";
import type { AdminContext } from "@/lib/admin/context";
import { adminHref } from "@/lib/admin/nav";
import { getPersonRegistry } from "@/lib/admin/portal-data";
import { plural } from "@/lib/portal/directory";
import { EmptyState, rowListClass, ScopeInputs } from "@/components/admin/AdminUi";
import { PersonAvatar } from "@/components/admin/PersonAvatar";
import { ArrowIcon } from "@/components/portal/PortalIcons";
import { fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

/** Choix d'un membre par l'adresse (`q`, puis `personId`) : utilisable sans JavaScript. */
export async function PersonPicker({ context, path, query, membersOnly = false }: { context: AdminContext; path: string; query?: string; membersOnly?: boolean }) {
  const { assignment } = context;
  const result = await getPersonRegistry(context, { query, status: "ACTIVE", membership: membersOnly ? "ACTIVE" : undefined });
  if (!result) return null;
  return <>
    <form action={path} className="flex flex-col gap-3 px-5 pb-5 sm:flex-row sm:items-end sm:px-7">
      <ScopeInputs assignment={assignment} />
      <div className="min-w-0 flex-1 sm:max-w-md"><label htmlFor="choix-membre" className={labelClass}>Nom, téléphone ou identifiant</label><input id="choix-membre" name="q" defaultValue={query} maxLength={80} autoComplete="off" className={fieldClass()} /></div>
      <button className={`${toolButtonClass} min-h-12`}>Chercher</button>
    </form>
    {result.people.length ? <>
      <ul className={`${rowListClass} !border-t`}>{result.people.map((person) => <li key={person.id}>
        <Link href={adminHref(assignment, path, { personId: person.id })} className="flex min-h-16 items-center gap-3 px-5 py-3 transition-colors hover:bg-sable-100 focus-visible:-outline-offset-4 sm:px-7">
          <PersonAvatar firstName={person.firstName} lastName={person.lastName} />
          <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold leading-snug text-marine-950">{person.firstName} {person.lastName}</span><span className="block text-[15px] leading-6">{[person.memberships[0]?.paroisse.name, person.gradeHistory[0]?.grade.name].filter(Boolean).join(" · ")}</span></span>
          <ArrowIcon className="h-5 w-5 shrink-0" />
        </Link>
      </li>)}</ul>
      {result.total > result.people.length && <p className="border-t border-marine-900/10 px-5 py-4 text-[15px] leading-6 sm:px-7">{result.people.length} membres affichés sur {plural(result.total, "membre")}. Écrivez un nom pour trouver les autres.</p>}
    </> : <div className="border-t border-marine-900/10"><EmptyState title="Aucun membre ne correspond">Vérifiez l’orthographe, ou essayez avec le nom de famille seul.</EmptyState></div>}
  </>;
}

/** Personne retenue, avec de quoi en changer. */
export function ChosenPerson({ name, detail, changeHref }: { name: string; detail?: string; changeHref: ReturnType<typeof adminHref> }) {
  return <div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="text-[17px] font-bold text-marine-950">{name}</p>{detail && <p className="text-[15px] leading-6">{detail}</p>}</div><Link href={changeHref} className="inline-flex min-h-11 items-center text-[15px] font-semibold text-marine-950 underline underline-offset-4">Choisir une autre personne</Link></div>;
}
