import Link from "next/link";
import type { Metadata, Route } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHref } from "@/lib/admin/nav";
import { getEditablePlace } from "@/lib/admin/public-page";
import { plural } from "@/lib/portal/directory";
import { getPublicPage } from "@/modules/organisation/public-page";
import { EmptyState, PageHeader, Panel, rowListClass } from "@/components/admin/AdminUi";
import { LeaderForm, LeaderRow, PublicInfoForm, PublicPhotoForm } from "@/components/admin/PublicPageForms";
import { secondaryButtonClass, textLinkClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Page publique | CV-AV Daloa" };

type Query = { role?: string; scopeId?: string; type?: string; lieu?: string };

export default async function PublicPageEditor({ searchParams }: { searchParams: Promise<Query> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const place = await getEditablePlace(context, query.type, query.lieu);
  if (!place) notFound();

  const { assignment } = context;
  const content = await getPublicPage(place.scopeType, place.scopeId);
  const target = { role: assignment.roleCode, scopeId: assignment.scopeId ?? "", placeType: place.scopeType, placeId: place.scopeId };
  const own = place.scopeType === assignment.scopeType && place.scopeId === assignment.scopeId;
  const back = own ? undefined : {
    href: adminHref(assignment, `/admin/organisation/${place.scopeType === "PAROISSE" ? "paroisses" : "doyennes"}/${place.scopeId}`), label: place.name,
  };

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title={own ? "Ma page publique" : "Page publique"} back={back}
        intro={`Ce que les visiteurs lisent sur ${place.name}${place.scopeType === "DIOCESE" ? ", à l’accueil du portail" : ""}. Chaque changement est visible tout de suite.`}
        action={<Link href={place.publicPath as Route} className={secondaryButtonClass}>Voir sur le portail</Link>} />
      <div key={place.scopeId} className="grid gap-6">
        <Panel id="informations" title="Informations">
          <PublicInfoForm target={target} values={{ ...content, address: place.address }} withAddress={place.scopeType === "PAROISSE"} />
        </Panel>
        <Panel flush shape="b" id="equipe" title={content.leaders.length ? `Équipe de responsables (${plural(content.leaders.length, "personne")})` : "Équipe de responsables"}
          intro="Seulement des adultes d’accord pour être présentés. Quand quelqu’un quitte sa fonction, retirez-le ici.">
          {content.leaders.length
            ? <ul className={rowListClass}>{content.leaders.map((leader, index) => <LeaderRow key={leader.id} target={target} leader={leader} first={index === 0} />)}</ul>
            : <EmptyState title="Personne n’est présenté pour l’instant">Ajoutez la première personne ci-dessous.</EmptyState>}
          <div className="border-t border-marine-900/10 px-5 py-5 sm:px-7 sm:pb-7">
            <h3 className="mb-4 text-[18px] font-bold text-marine-950">Ajouter une personne</h3>
            <LeaderForm target={target} />
          </div>
        </Panel>
        <div className={`grid items-start gap-6 ${place.scopeType === "DIOCESE" ? "" : "xl:grid-cols-2"}`}>
          <Panel shape="c" id="photo-equipe" title="Photo de l’équipe" intro="Une photo de groupe des responsables.">
            <PublicPhotoForm target={target} kind="team" src={content.teamPhoto} alt="Photo de l’équipe de responsables" />
          </Panel>
          {place.scopeType !== "DIOCESE" && (
            <Panel shape="d" id="photo-lieu" title={place.scopeType === "PAROISSE" ? "Photo de l’église" : "Photo du doyenné"} intro="En grand en haut de la page, et dans l’annuaire. Sans envoi de votre part, le portail garde l’image actuelle.">
              <PublicPhotoForm target={target} kind="cover" src={content.cover} alt={place.scopeType === "PAROISSE" ? "Photo de l’église" : "Photo du doyenné"} />
            </Panel>
          )}
        </div>
        {context.isDiocesanAdmin && own && <p className="text-[15px] leading-6">Pour la page d’un doyenné ou d’une paroisse, ouvrez sa fiche dans <Link href={adminHref(assignment, "/admin/organisation")} className={textLinkClass}>Doyennés et paroisses</Link>.</p>}
      </div>
    </ScopedAdminShell>
  );
}
