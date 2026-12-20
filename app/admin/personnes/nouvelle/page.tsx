import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { getParishOptions } from "@/lib/admin/headcounts";
import { adminHref } from "@/lib/admin/nav";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/admin/AdminUi";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { RegisterMemberForm } from "@/components/registration/RegisterMemberForm";

export const dynamic = "force-dynamic";

export default async function NewPersonPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string; parishId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const listHref = adminHref(context.assignment, "/admin/personnes");
  if (!context.canRegisterMember) redirect(listHref);
  const [deaneries, branches] = await Promise.all([
    getParishOptions(context),
    prisma.grade.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <ScopedAdminShell context={context}>
      <div className="max-w-3xl">
        <PageHeader title="Inscrire un membre" back={{ href: listHref, label: "Membres" }} intro="Sa fiche et son compte de connexion sont créés en même temps. Son identifiant et son mot de passe provisoire s’affichent à la fin." />
        <RegisterMemberForm assignment={context.assignment} deaneries={deaneries} branches={branches} parishId={query.parishId} />
      </div>
    </ScopedAdminShell>
  );
}
