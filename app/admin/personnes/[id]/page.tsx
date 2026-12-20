import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { adminRoleLabels, getAdminContext } from "@/lib/admin/context";
import { adminHref } from "@/lib/admin/nav";
import { getPersonRecord } from "@/lib/admin/portal-data";
import { getScopeName, scopeLabel } from "@/lib/admin/territory";
import { prisma } from "@/lib/prisma";
import { Disclosure, Fact, Notice, PageHeader, Panel } from "@/components/admin/AdminUi";
import { deaneryLabel, formatDate, leadershipLabel, personStatusBadges } from "@/components/admin/format";
import { PersonAvatar } from "@/components/admin/PersonAvatar";
import { textLinkClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { CreateMembershipForm } from "@/components/registration/CreateMembershipForm";
import { CreateMandateForm } from "@/components/registration/CreateMandateForm";
import { EndMandateButton } from "@/components/registration/EndMandateButton";
import { CreateTeamLeadershipForm } from "@/components/registration/CreateTeamLeadershipForm";
import { EndTeamLeadershipButton } from "@/components/registration/EndTeamLeadershipButton";
import { PersonCivilIdentityForm } from "@/components/registration/PersonCivilIdentityForm";
import { GradeProposalForm } from "@/components/registration/GradeProposalForm";

export const dynamic = "force-dynamic";

const roleLabels: Record<string, string> = { ...adminRoleLabels, MILITANT: "Militant" };
const listClass = "divide-y divide-marine-900/10";

export default async function PersonProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ role?: string; scopeId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  if (!context.canReadPeople) notFound();
  const person = await getPersonRecord(context, id);
  if (!person) notFound();

  const { assignment } = context;
  const listHref = adminHref(assignment, "/admin/personnes");
  const profileHref = adminHref(assignment, `/admin/personnes/${encodeURIComponent(person.id)}`);
  const activeRoles = person.account?.userRoles.filter((assignment) => !assignment.endDate) ?? [];
  const guardian = person.tutorsAsMinor[0];
  const activeGrade = person.gradeHistory.find((grade) => !grade.endedAt);
  let gradeProposalOptions: { id: string; name: string }[] = [];
  let hasPendingGradeProposal = false;
  if (context.assignment.roleCode === "CHEF" && context.assignment.scopeType === "EQUIPE" && context.assignment.scopeId) {
    const currentTeamMembership = await prisma.membership.findFirst({ where: { personId: person.id, teamId: context.assignment.scopeId, isActive: true, endDate: null }, select: { id: true } });
    if (currentTeamMembership) {
      const [grades, pendingProposal] = await Promise.all([
        prisma.grade.findMany({ where: { isActive: true, category: "MILITANT", ...(activeGrade ? { order: { gt: activeGrade.grade.order } } : {}) }, orderBy: { order: "asc" }, select: { id: true, name: true } }),
        prisma.gradeProposal.findFirst({ where: { personId: person.id, status: "PENDING" }, select: { id: true } }),
      ]);
      gradeProposalOptions = grades;
      hasPendingGradeProposal = Boolean(pendingProposal);
    }
  }
  const activeQualifications = person.chefQualifications.filter((qualification) => !qualification.endedAt);
  let membershipSections: { id: string; name: string; teams: { id: string; name: string }[] }[] = [];
  let fixedTeam: { id: string; name: string } | undefined;
  let mandateScopes: { type: "DIOCESE" | "DOYENNE" | "PAROISSE" | "SECTION" | "EQUIPE"; id: string; name: string; path: string }[] = [];
  let mandateFonctions: { code: string; label: string }[] = [];
  let leadershipTeams: { id: string; name: string; sectionName: string }[] = [];
  const mandateRole = ["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"].includes(context.assignment.roleCode)
    ? context.assignment.roleCode as "SUPER_ADMIN" | "ADMIN_DOYENNE" | "ADMIN_PAROISSE"
    : null;
  if (context.canManageMembership && person.status === "ACTIVE" && person.activeMembershipCount === 0) {
    if (context.assignment.roleCode === "ADMIN_PAROISSE" && context.assignment.scopeType === "PAROISSE" && context.assignment.scopeId) {
      membershipSections = await prisma.section.findMany({
        where: { paroisseId: context.assignment.scopeId, isActive: true, paroisse: { isActive: true, doyenne: { isActive: true } } },
        orderBy: { name: "asc" }, select: { id: true, name: true, teams: { where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } } },
      });
    } else if (context.assignment.roleCode === "CHEF" && context.assignment.scopeType === "EQUIPE" && context.assignment.scopeId) {
      const team = await prisma.team.findFirst({
        where: { id: context.assignment.scopeId, isActive: true, section: { isActive: true, paroisse: { isActive: true, doyenne: { isActive: true } } } },
        select: { id: true, name: true, section: { select: { id: true, name: true } } },
      });
      if (team) {
        fixedTeam = { id: team.id, name: team.name };
        membershipSections = [{ ...team.section, teams: [{ id: team.id, name: team.name }] }];
      }
    }
  }
  if (context.canCreateMandate && mandateRole) {
    mandateFonctions = await prisma.fonction.findMany({
      where: { code: { notIn: mandateRole === "SUPER_ADMIN" ? ["REFERENT_SECURITE"] : mandateRole === "ADMIN_PAROISSE" ? ["REFERENT_SECURITE", "AUMONIER"] : ["REFERENT_SECURITE", "AUMONIER", "CHEF_SECTION"] } },
      orderBy: { label: "asc" }, select: { code: true, label: true },
    });
    if (mandateRole === "ADMIN_DOYENNE" && context.assignment.scopeId) {
      const deanery = await prisma.doyenne.findFirst({ where: { id: context.assignment.scopeId, isActive: true, diocese: { isActive: true } }, select: { id: true, name: true } });
      if (deanery) mandateScopes = [{ type: "DOYENNE", id: deanery.id, name: deanery.name, path: deaneryLabel(deanery.name) }];
    } else if (mandateRole === "ADMIN_PAROISSE" && context.assignment.scopeId) {
      const parish = await prisma.paroisse.findFirst({ where: { id: context.assignment.scopeId, isActive: true, doyenne: { isActive: true } }, select: { id: true, name: true, doyenne: { select: { name: true } } } });
      if (parish) {
        mandateScopes.push({ type: "PAROISSE", id: parish.id, name: parish.name, path: `Paroisse ${parish.name}` });
        const sections = await prisma.section.findMany({ where: { paroisseId: parish.id, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
        const teams = await prisma.team.findMany({ where: { isActive: true, section: { paroisseId: parish.id, isActive: true } }, orderBy: { name: "asc" }, select: { id: true, name: true, section: { select: { name: true } } } });
        mandateScopes.push(...sections.map((section) => ({ type: "SECTION" as const, id: section.id, name: section.name, path: `Section ${section.name} (${parish.name})` })));
        mandateScopes.push(...teams.map((team) => ({ type: "EQUIPE" as const, id: team.id, name: team.name, path: `Équipe ${team.name} (${team.section.name}, ${parish.name})` })));
      }
    } else if (mandateRole === "SUPER_ADMIN") {
      const dioceses = await prisma.diocese.findMany({ where: { isActive: true, ...(context.assignment.scopeId ? { id: context.assignment.scopeId } : {}) }, orderBy: { name: "asc" }, select: { id: true, name: true } });
      for (const diocese of dioceses) {
        mandateScopes.push({ type: "DIOCESE", id: diocese.id, name: diocese.name, path: diocese.name });
        const deaneries = await prisma.doyenne.findMany({ where: { dioceseId: diocese.id, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
        mandateScopes.push(...deaneries.map((deanery) => ({ type: "DOYENNE" as const, id: deanery.id, name: deanery.name, path: deaneryLabel(deanery.name) })));
        const parishes = await prisma.paroisse.findMany({ where: { isActive: true, doyenne: { dioceseId: diocese.id, isActive: true } }, orderBy: { name: "asc" }, select: { id: true, name: true, doyenne: { select: { name: true } } } });
        const parishIds = parishes.map((parish) => parish.id);
        mandateScopes.push(...parishes.map((parish) => ({ type: "PAROISSE" as const, id: parish.id, name: parish.name, path: `Paroisse ${parish.name} (${deaneryLabel(parish.doyenne.name)})` })));
        const sections = await prisma.section.findMany({ where: { paroisseId: { in: parishIds }, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, paroisse: { select: { name: true } } } });
        mandateScopes.push(...sections.map((section) => ({ type: "SECTION" as const, id: section.id, name: section.name, path: `Section ${section.name} (${section.paroisse.name})` })));
        const teams = await prisma.team.findMany({ where: { isActive: true, section: { paroisseId: { in: parishIds }, isActive: true } }, orderBy: { name: "asc" }, select: { id: true, name: true, section: { select: { name: true, paroisse: { select: { name: true } } } } } });
        mandateScopes.push(...teams.map((team) => ({ type: "EQUIPE" as const, id: team.id, name: team.name, path: `Équipe ${team.name} (${team.section.name}, ${team.section.paroisse.name})` })));
      }
    }
  }
  if (context.canManageTeamLeadership && context.assignment.scopeType === "PAROISSE" && context.assignment.scopeId) {
    leadershipTeams = (await prisma.team.findMany({
      where: { isActive: true, section: { isActive: true, paroisseId: context.assignment.scopeId, paroisse: { isActive: true, doyenne: { isActive: true } } } },
      orderBy: [{ section: { name: "asc" } }, { name: "asc" }], select: { id: true, name: true, section: { select: { name: true } } },
    })).map((team) => ({ id: team.id, name: team.name, sectionName: team.section.name }));
  }

  // Les lieux des fonctions et des rôles, en clair : « Section Saint-Jean », pas « Section ».
  const placeKey = (scopeType: string, scopeId: string | null) => `${scopeType}:${scopeId ?? ""}`;
  const placesToName = new Map<string, { scopeType: string; scopeId: string | null }>([
    ...person.registryEntries.map((entry) => [placeKey(entry.scopeType, entry.scopeId), entry] as const),
    ...person.mandatesHeld.map((mandate) => [placeKey(mandate.scopeType, mandate.scopeId), mandate] as const),
    ...activeRoles.map((role) => [placeKey(role.scopeType, role.scopeId), role] as const),
  ]);
  const placeNames = new Map(await Promise.all([...placesToName].map(async ([key, place]) => [key, await getScopeName(place.scopeType, place.scopeId)] as const)));
  const placeName = (scopeType: string, scopeId: string | null) => placeNames.get(placeKey(scopeType, scopeId)) ?? scopeLabel(scopeType);

  const now = new Date();
  const name = `${person.firstName} ${person.lastName}`;
  const currentMembership = person.memberships.find((membership) => membership.isActive);
  const mandates = person.mandatesHeld.map((mandate) => {
    const current = mandate.status === "ACTIVE" && mandate.startDate <= now && (!mandate.endDate || mandate.endDate >= now);
    const scheduled = mandate.status === "ACTIVE" && mandate.startDate > now;
    const canEnd = context.canEndMandate && mandateRole !== null && (mandateRole !== "ADMIN_DOYENNE" || (mandate.scopeType === "DOYENNE" && mandate.scopeId === assignment.scopeId));
    return { ...mandate, current, scheduled, canEnd };
  });
  const currentFunctions = [...mandates.filter((mandate) => mandate.current).map((mandate) => mandate.fonction.label), ...person.teamLeaderships.filter((leadership) => !leadership.endedAt).map((leadership) => `${leadershipLabel(leadership.role)}, ${leadership.team.name}`)];
  const account = !person.account ? "Aucun compte" : person.account.status === "ACTIVE" ? "Compte actif" : person.account.status === "SUSPENDED" ? "Compte suspendu" : "Compte bloqué";
  const status = personStatusBadges[person.status];
  const canAddMembership = context.canManageMembership && person.status === "ACTIVE" && person.activeMembershipCount === 0;
  const finishedGrades = person.gradeHistory.filter((grade) => grade.endedAt);

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title={name} back={{ href: listHref, label: assignment.roleCode === "CHEF" ? "Mes membres" : "Membres" }} />

      <section aria-label="En bref" className="forme-a mb-6 bg-ciel-200 p-5 shadow-pose sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-7">
          <PersonAvatar size="lg" firstName={person.firstName} lastName={person.lastName} />
          <dl className="grid min-w-0 flex-1 gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
            <Fact label="Paroisse et équipe">{currentMembership ? <>{currentMembership.paroisse.name}<span className="block font-normal">{[currentMembership.section.name, currentMembership.team?.name].filter(Boolean).join(", ")}</span></> : "Sans paroisse"}</Fact>
            <Fact label="Fonction">{currentFunctions.length ? currentFunctions.map((item) => <span key={item} className="block">{item}</span>) : "Aucune"}</Fact>
            <Fact label="Grade">{activeGrade?.grade.name ?? "Non renseigné"}{activeQualifications.length > 0 && <span className="block font-normal">{activeQualifications.map((item) => item.code).join(", ")}</span>}</Fact>
            <Fact label="Compte de connexion">{account}</Fact>
          </dl>
          {person.status !== "ACTIVE" && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
        </div>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-6">
          <Panel id="paroisse-equipe" title="Paroisse et équipe">
            {person.memberships.length ? <ol className={listClass}>{person.memberships.map((membership, index) => (
              <li key={`${membership.startDate.toISOString()}-${index}`} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[17px] font-bold text-marine-950">{membership.paroisse.name}</p><StatusBadge tone={membership.isActive ? "positive" : "neutral"}>{membership.isActive ? "En cours" : "Terminé"}</StatusBadge></div>
                <p className="mt-0.5 text-[15px] leading-6">{[membership.section.name, membership.team?.name, deaneryLabel(membership.paroisse.doyenne.name)].filter(Boolean).join(" · ")}</p>
                <p className="text-[15px] leading-6">Année {membership.pastoralYear}, depuis le {formatDate(membership.startDate)}{membership.endDate ? ` jusqu’au ${formatDate(membership.endDate)}` : ""}</p>
              </li>
            ))}</ol> : <p className="text-[15px] leading-6">{name} n’est rattaché à aucune paroisse {context.assignment.scopeType === "DIOCESE" ? "" : "que vous gérez"}.</p>}
            {canAddMembership && (membershipSections.length > 0 || ["ADMIN_PAROISSE", "CHEF"].includes(assignment.roleCode)) && <div className="mt-5"><Disclosure label={fixedTeam ? "Ajouter à mon équipe" : "Choisir une section et une équipe"}><CreateMembershipForm personId={person.id} role={assignment.roleCode as "ADMIN_PAROISSE" | "CHEF"} scopeId={assignment.scopeId ?? ""} sections={membershipSections} fixedTeamId={fixedTeam?.id} fixedTeamName={fixedTeam?.name} returnHref={profileHref} /></Disclosure></div>}
            {context.canManageMembership && person.status === "ACTIVE" && person.activeMembershipCount > 0 && <p className="mt-5 text-[15px] leading-6">Pour changer de paroisse, la personne envoie une demande de transfert depuis la page <Link href="/pre-inscription" className={textLinkClass}>pré-inscription</Link> ; vous la validez ensuite.</p>}
          </Panel>

          <Panel id="fonctions" title="Fonctions" shape="b">
            {mandates.length || person.teamLeaderships.length ? <ul className={listClass}>
              {mandates.map((mandate) => (
                <li key={mandate.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[17px] font-bold text-marine-950">{mandate.fonction.label}</h3><StatusBadge tone={mandate.current ? "positive" : mandate.scheduled ? "info" : "neutral"}>{mandate.current ? "En cours" : mandate.scheduled ? "À venir" : "Terminée"}</StatusBadge></div>
                  <p className="mt-0.5 text-[15px] leading-6">{[mandate.governanceBody?.name, placeName(mandate.scopeType, mandate.scopeId)].filter(Boolean).join(" · ")}</p>
                  <p className="text-[15px] leading-6">Depuis le {formatDate(mandate.startDate)}{mandate.endDate ? ` jusqu’au ${formatDate(mandate.endDate)}` : ", sans date de fin"}</p>
                  {mandate.validatedAt && <p className="text-[15px] leading-6">Nomination enregistrée le {formatDate(mandate.validatedAt)}, référence {mandate.appointmentReference}</p>}
                  {mandate.canEnd && mandate.current && mandateRole && <EndMandateButton mandateId={mandate.id} personId={person.id} role={mandateRole} actorScopeId={assignment.scopeId} />}
                </li>
              ))}
              {person.teamLeaderships.map((leadership) => (
                <li key={leadership.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[17px] font-bold text-marine-950">{leadershipLabel(leadership.role)}</h3><StatusBadge tone={leadership.endedAt ? "neutral" : "positive"}>{leadership.endedAt ? "Terminée" : "En cours"}</StatusBadge></div>
                  <p className="mt-0.5 text-[15px] leading-6">{leadership.team.name} · {leadership.team.section.name}</p>
                  <p className="text-[15px] leading-6">Année {leadership.pastoralYear}{leadership.endedAt ? `, terminée le ${formatDate(leadership.endedAt)}` : ""}</p>
                  {context.canManageTeamLeadership && !leadership.endedAt && <EndTeamLeadershipButton leadershipId={leadership.id} personId={person.id} actorScopeId={assignment.scopeId!} />}
                </li>
              ))}
            </ul> : <p className="text-[15px] leading-6">Aucune fonction enregistrée.</p>}
            {person.status === "ACTIVE" && <div className="mt-5 grid gap-3">
              {context.canManageTeamLeadership && assignment.scopeId && <Disclosure label="Désigner un responsable"><CreateTeamLeadershipForm personId={person.id} personName={name} actorScopeId={assignment.scopeId} teams={leadershipTeams} returnHref={profileHref} /></Disclosure>}
              {context.canCreateMandate && mandateRole && <Disclosure label="Donner une fonction"><CreateMandateForm personId={person.id} role={mandateRole} actorScopeId={assignment.scopeId} scopes={mandateScopes} fonctions={mandateFonctions} returnHref={profileHref} today={now.toISOString().slice(0, 10)} /></Disclosure>}
            </div>}
          </Panel>

          <Panel id="grades" title="Grade et formation" shape="c">
            <dl className="grid gap-5 sm:grid-cols-2">
              <Fact label="Grade actuel">{activeGrade ? <>{activeGrade.grade.name}<span className="block font-normal">Depuis le {formatDate(activeGrade.obtainedAt)}</span></> : "Non renseigné"}</Fact>
              <Fact label="Formation de responsable">{activeQualifications.length ? activeQualifications.map((qualification) => <span key={`${qualification.code}-${qualification.obtainedAt.toISOString()}`} className="block">{qualification.code}<span className="block font-normal">Obtenue le {formatDate(qualification.obtainedAt)}</span></span>) : "Aucune"}</Fact>
              {finishedGrades.length > 0 && <Fact label="Grades précédents" className="sm:col-span-2">{finishedGrades.map((grade, index) => <span key={`${grade.grade.name}-${index}`} className="block font-normal">{grade.grade.name}, du {formatDate(grade.obtainedAt)} au {formatDate(grade.endedAt!)}</span>)}</Fact>}
            </dl>
            {assignment.roleCode === "CHEF" && (hasPendingGradeProposal ? <Notice className="mt-5">Votre proposition de grade attend la décision de la paroisse.</Notice> : gradeProposalOptions.length > 0 ? <div className="mt-5"><Disclosure label="Proposer un grade"><GradeProposalForm personId={person.id} teamId={assignment.scopeId!} grades={gradeProposalOptions} /></Disclosure></div> : null)}
          </Panel>
        </div>

        <div className="grid min-w-0 gap-6">
          <Panel id="coordonnees" title="Identité et coordonnées" shape="d">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="Téléphone">{person.phone ? <a href={`tel:${person.phone.replace(/[^+\d]/g, "")}`} className={textLinkClass}>{person.phone}</a> : "Non renseigné"}</Fact>
              <Fact label="E-mail">{person.email ? <a href={`mailto:${person.email}`} className={`break-all ${textLinkClass}`}>{person.email}</a> : "Non renseigné"}</Fact>
              <Fact label="Date de naissance">{formatDate(person.birthDate)}</Fact>
              <Fact label="Sexe">{person.sex === "F" ? "Féminin" : "Masculin"}</Fact>
              <Fact label="Adresse" className="sm:col-span-2">{[person.addressLine, person.addressCity, person.addressPostalCode].filter(Boolean).join(", ") || "Non renseignée"}</Fact>
              {guardian && <Fact label="Représentant légal" className="sm:col-span-2">{guardian.firstName} {guardian.lastName} ({guardian.relationship})<span className="block font-normal">{[guardian.phone, guardian.email].filter(Boolean).join(" · ")}</span></Fact>}
            </dl>
            {context.canUpdateIdentity && <div className="mt-5"><Disclosure label="Corriger le nom ou la naissance"><PersonCivilIdentityForm personId={person.id} role={assignment.roleCode} scopeId={assignment.scopeId ?? ""} firstName={person.firstName} lastName={person.lastName} birthDate={person.birthDate} guardian={guardian ? { id: guardian.id, firstName: guardian.firstName, lastName: guardian.lastName } : undefined} /></Disclosure></div>}
          </Panel>

          <Panel id="compte" title="Compte de connexion" shape="a">
            <p className="text-[17px] font-bold text-marine-950">{account}</p>
            {activeRoles.length ? <ul className="mt-2 grid gap-2">{activeRoles.map((role) => <li key={`${role.role.code}-${role.scopeType}-${role.scopeId ?? ""}`} className="text-[15px] leading-6"><strong className="text-marine-950">{roleLabels[role.role.code] ?? "Autre rôle"}</strong>, {placeName(role.scopeType, role.scopeId)}<span className="block">Depuis le {formatDate(role.startDate)}</span></li>)}</ul>
              : <p className="mt-1 text-[15px] leading-6">{person.account ? "Aucun rôle en cours dans les lieux que vous gérez." : "Cette personne ne peut pas se connecter. Elle reste membre du mouvement."}</p>}
          </Panel>

          <p className="text-[14px] leading-6">Fiche créée le {formatDate(person.createdAt)}{person.registryEntries.length ? ` dans ${person.registryEntries.map((entry) => placeName(entry.scopeType, entry.scopeId)).join(", ")}` : ""}.</p>
        </div>
      </div>
    </ScopedAdminShell>
  );
}
