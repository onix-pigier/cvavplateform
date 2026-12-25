import Link from "next/link";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { MemberHeader } from "@/components/account/MemberHeader";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { PageHeader, Panel, rowClass, rowListClass } from "@/components/admin/AdminUi";
import { accountPages } from "@/lib/admin/nav";
import { getScopeName } from "@/lib/admin/territory";
import { getSession } from "@/lib/auth";
import { roleDestination } from "@/lib/role-home";

const roleLabels: Record<string, string> = {
  SUPER_ADMIN: "Administration diocésaine", ADMIN_DOYENNE: "Administration du doyenné", ADMIN_PAROISSE: "Administration paroissiale",
  CHEF: "Espace responsable", MILITANT: "Espace militant", AUMONIER_DIOCESE: "Aumônerie diocésaine",
  AUMONIER_DOYENNE: "Aumônerie du doyenné", AUMONIER_PAROISSE: "Aumônerie paroissiale", PARRAIN_MARRAINE: "Espace parrain ou marraine",
};
const lineClass = `${rowClass} flex min-h-16 items-center gap-4 transition-colors hover:bg-sable-100 focus-visible:-outline-offset-4`;

export default async function WorkspacePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const roles = await Promise.all(session.roles.filter((role) => roleLabels[role.roleCode]).map(async (role) => ({ ...role, place: role.scopeType === "SELF" ? null : await getScopeName(role.scopeType, role.scopeId) })));

  return (
    <div className="portail min-h-screen">
      <MemberHeader subtitle={session.username} />
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-6 sm:px-6 lg:pt-10">
        <PageHeader title={roles.length ? "Choisir mon espace" : "Aucun rôle actif"} intro={roles.length > 1 ? "Votre compte a plusieurs rôles. Choisissez celui que vous voulez utiliser maintenant." : roles.length ? "Votre espace est prêt." : "Aucun rôle n’est lié à ce compte. Contactez l’administrateur diocésain."} />
        <div className="grid gap-6">
          {roles.length > 0 && <Panel flush id="mes-roles" title="Mes rôles"><ul className={rowListClass}>{roles.map((role) => (
            <li key={`${role.roleCode}-${role.scopeId}`}><Link href={roleDestination(role.roleCode, role.scopeId) as Route} className={lineClass}><span className="min-w-0 flex-1"><span className="block text-[17px] font-bold text-marine-950">{roleLabels[role.roleCode]}</span>{role.place && <span className="block text-[15px]">{role.place}</span>}</span><AdminIcon name="chevron" className="h-5 w-5 -rotate-90" /></Link></li>
          ))}</ul></Panel>}
          <Panel flush id="mon-compte" title="Mon compte" shape="d"><ul className={rowListClass}>{accountPages.map((page) => (
            <li key={page.path}><Link href={page.path} className={lineClass}><AdminIcon name={page.icon} /><span className="min-w-0 flex-1 text-[17px] font-bold text-marine-950">{page.label}</span><AdminIcon name="chevron" className="h-5 w-5 -rotate-90" /></Link></li>
          ))}</ul></Panel>
        </div>
      </main>
    </div>
  );
}
