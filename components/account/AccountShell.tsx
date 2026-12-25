import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { MemberHeader } from "@/components/account/MemberHeader";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { PageHeader } from "@/components/admin/AdminUi";
import { accountPages } from "@/lib/admin/nav";
import type { SessionPayload } from "@/lib/auth";
import { roleHomePath } from "@/lib/role-home";

/** Cadre des pages du compte, identique pour un militant et un responsable. */
export function AccountShell({ session, current, title, intro, children }: { session: SessionPayload; current: (typeof accountPages)[number]["path"]; title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <div className="portail min-h-screen">
      <MemberHeader subtitle={`Mon compte · ${session.username}`} />
      <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-6 sm:px-6 lg:pt-8">
        <PageHeader title={title} intro={intro} back={{ href: roleHomePath(session.roles) as Route, label: "Retour à mon espace" }} />
        <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8">
          <nav aria-label="Mon compte" className="rounded-[28px_28px_28px_8px] bg-marine-900 p-3 shadow-pose">
            <ul className="grid gap-0.5">{accountPages.map((page) => (
              <li key={page.path}><Link href={page.path} aria-current={page.path === current ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-2xl px-3 py-1.5 text-[15px] transition-colors ${page.path === current ? "bg-sable-50 font-bold text-marine-950" : "font-medium text-sable-50 hover:bg-marine-700"}`}><AdminIcon name={page.icon} />{page.label}</Link></li>
            ))}</ul>
          </nav>
          <div className="grid min-w-0 gap-6">{children}</div>
        </div>
      </main>
    </div>
  );
}
