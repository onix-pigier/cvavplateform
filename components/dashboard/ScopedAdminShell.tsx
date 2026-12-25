import { cache, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Route } from "next";
import { logout } from "@/app/(auth)/logout/actions";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { MessageChime } from "@/components/admin/MessageAlerts";
import { MenuIcon, SearchIcon } from "@/components/portal/PortalIcons";
import { AdminNav } from "@/components/dashboard/AdminNav";
import { MenuDetails } from "@/components/dashboard/MenuDetails";
import type { AdminContext } from "@/lib/admin/context";
import { adminHome, adminNavigation, currentPlace } from "@/lib/admin/nav";
import { getAdminNavCounts } from "@/lib/admin/nav-counts";

/** Compteurs lus une seule fois par requête, partagés par le menu et l'accueil. */
export const getNavCounts = cache(getAdminNavCounts);

const accountItem = "flex min-h-11 w-full items-center rounded-2xl px-3 text-left text-[15px] font-medium transition-colors";

function AccountLinks({ context, dark = false }: { context: AdminContext; dark?: boolean }) {
  const { assignment, assignments } = context;
  const hover = dark ? "text-sable-50 hover:bg-marine-700" : "text-marine-950 hover:bg-sable-100";
  return (
    <>
      {assignments.length > 1 && (
        <div className={`mb-2 border-b pb-2 ${dark ? "border-sable-50/20" : "border-marine-900/10"}`}>
          <p className={`px-3 pb-1 text-[13px] font-medium ${dark ? "text-ciel-200" : "text-marine-700"}`}>Changer de rôle</p>
          <ul>
            {assignments.map((item) => {
              const active = item.roleCode === assignment.roleCode && item.scopeId === assignment.scopeId;
              return (
                <li key={`${item.roleCode}-${item.scopeId}`}>
                  <Link href={adminHome(item)} aria-current={active ? "true" : undefined} className={`flex min-h-11 flex-col justify-center rounded-2xl px-3 py-1.5 leading-tight transition-colors ${active ? "bg-ciel-200 text-marine-950" : hover}`}>
                    <span className="text-[15px] font-semibold">{item.roleLabel}</span>
                    <span className="text-[13px]">{item.scopeName}{active ? " · rôle en cours" : ""}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {assignment.roleCode !== "CHEF_TERRAIN" && <>
        <Link href={"/espace/profil" as Route} className={`${accountItem} ${hover}`}>Profil et coordonnées</Link>
        <Link href={"/espace/appareils" as Route} className={`${accountItem} ${hover}`}>Mes appareils et Google</Link>
      </>}
      <Link href="/" className={`${accountItem} ${hover}`}>Portail public</Link>
      <form action={logout}><button type="submit" className={`${accountItem} ${hover}`}>Se déconnecter</button></form>
    </>
  );
}

/** Cadre commun du panel : en-tête avec recherche, menu selon le rôle, contenu. */
export async function ScopedAdminShell({ context, query, children }: { context: AdminContext; query?: string; children: ReactNode }) {
  const { assignment } = context;
  const groups = adminNavigation(context, await getNavCounts(context));
  const place = currentPlace(context);
  const home = adminHome(assignment);

  return (
    <div className="portail min-h-screen">
      {assignment.roleCode === "SUPER_ADMIN" && <MessageChime />}
      <a href="#contenu" className="sr-only z-50 rounded-full bg-marine-900 px-5 py-3 font-semibold text-sable-50 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Aller au contenu</a>
      <header className="relative z-30 border-b border-marine-900/10 bg-sable-50 lg:sticky lg:top-0">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
          <Link href={home} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-2xl lg:w-[16rem] lg:flex-none">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white p-0.5 shadow-pose"><Image src="/assets/public/logo.png" alt="" width={80} height={80} className="h-full w-full object-contain" /></span>
            <span className="min-w-0 leading-tight">
              <span className="block text-[17px] font-bold text-marine-950">CV-AV Daloa</span>
              <span className="block truncate text-[13px] text-marine-700">{place}</span>
            </span>
          </Link>

          {assignment.roleCode !== "CHEF_TERRAIN" && (
            <form role="search" action="/admin/recherche" className="relative order-last w-full lg:order-none lg:max-w-xl lg:flex-1">
              <input type="hidden" name="role" value={assignment.roleCode} />
              <input type="hidden" name="scopeId" value={assignment.scopeId ?? ""} />
              <label htmlFor="recherche-panel" className="sr-only">Rechercher dans le panel</label>
              <input id="recherche-panel" key={query} type="search" name="q" defaultValue={query} maxLength={80} placeholder="Membre, paroisse, activité…" className="block min-h-12 w-full rounded-full border-2 border-marine-900/20 bg-white/70 py-2 pl-5 pr-14 text-base text-marine-950 transition-colors placeholder:text-marine-700/80 hover:border-marine-900/40 focus:border-marine-900 focus:bg-white" />
              <button type="submit" aria-label="Rechercher" className="absolute right-0.5 top-0.5 grid h-11 w-11 place-items-center rounded-full text-marine-950 hover:bg-sable-100"><SearchIcon /></button>
            </form>
          )}

          <MenuDetails
            className="group relative ml-auto hidden lg:block"
            summaryClassName="flex min-h-12 items-center gap-3 rounded-full border-2 border-marine-900/20 py-1 pl-5 pr-4 transition-colors hover:border-marine-900/50"
            summary={<><span className="max-w-[15rem] leading-tight"><span className="block truncate text-[15px] font-semibold text-marine-950">{context.userName}</span><span className="block truncate text-[13px] text-marine-700">{context.roleLabel}</span></span><AdminIcon name="chevron" className="h-5 w-5 transition-transform group-open:rotate-180" /></>}
          >
            <div className="absolute right-0 top-[calc(100%+0.5rem)] w-72 rounded-[24px_8px_24px_24px] bg-sable-50 p-2 shadow-pose ring-1 ring-marine-900/10"><AccountLinks context={context} /></div>
          </MenuDetails>

          <MenuDetails
            className="lg:hidden"
            summaryClassName="flex min-h-11 items-center gap-2 rounded-full bg-marine-900 px-4 text-[15px] font-semibold text-sable-50 hover:bg-marine-700"
            summary={<><MenuIcon />Menu</>}
          >
            <div className="absolute inset-x-3 top-[4.5rem] z-40 rounded-[28px_8px_28px_28px] bg-marine-900 p-3 shadow-pose">
              <AdminNav groups={groups} />
              <div className="mt-4 border-t border-sable-50/20 pt-3">
                <p className="px-3 pb-2 leading-tight text-sable-50"><span className="block text-[15px] font-semibold">{context.userName}</span><span className="text-[13px] text-ciel-200">{context.roleLabel}</span></p>
                <AccountLinks context={context} dark />
              </div>
            </div>
          </MenuDetails>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8 lg:px-6">
        <aside className="sticky top-[5.75rem] my-5 hidden max-h-[calc(100dvh-7rem)] self-start overflow-y-auto rounded-[28px_28px_28px_8px] bg-marine-900 p-3 shadow-pose lg:block print:hidden"><AdminNav groups={groups} /></aside>
        <main id="contenu" tabIndex={-1} className="min-w-0 px-4 pb-16 pt-6 focus:outline-none sm:px-6 lg:px-0 lg:pt-8">{children}</main>
      </div>
    </div>
  );
}
