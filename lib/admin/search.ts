import "server-only";
import { prisma } from "@/lib/prisma";
import type { AdminContext } from "@/lib/admin/context";
import { getPersonRegistry, resolveActivityScopes } from "@/lib/admin/portal-data";
import { scopedDeaneryWhere } from "@/lib/admin/territory";
import { matchesDirectoryQuery, normalizeSearchText, plural, stripDeaneryPrefix } from "@/lib/portal/directory";

export type AdminSearchHit = { id: string; title: string; detail: string };
export type AdminSearchResults = { people: AdminSearchHit[]; parishes: AdminSearchHit[]; deaneries: AdminSearchHit[]; activities: AdminSearchHit[] };

const LIMIT = 10;

/** Recherche de l'en-tête : chaque groupe suit le périmètre et le droit de lecture de sa liste. */
export async function searchAdmin(context: AdminContext, query: string): Promise<AdminSearchResults> {
  const text = query.trim().slice(0, 80);
  // L'accès de secours ne sert qu'à l'appel : aucune recherche.
  if (text.length < 2 || context.assignment.roleCode === "CHEF_TERRAIN") return { people: [], parishes: [], deaneries: [], activities: [] };
  const [people, territory, activities] = await Promise.all([
    context.canReadPeople ? searchPeople(context, text) : [],
    context.canReadOrganisation ? searchTerritory(context, text) : { parishes: [], deaneries: [] },
    context.canReadActivities ? searchActivities(context, text) : [],
  ]);
  return { people, ...territory, activities };
}

async function searchPeople(context: AdminContext, text: string): Promise<AdminSearchHit[]> {
  const registry = await getPersonRegistry(context, { query: text, pageSize: LIMIT });
  return (registry?.people ?? []).map((person) => {
    const membership = person.memberships[0];
    return {
      id: person.id,
      title: `${person.firstName} ${person.lastName}`,
      detail: membership
        ? [membership.paroisse.name, membership.team?.name ?? membership.section.name].join(" · ")
        : person.mandatesHeld[0]?.fonction.label ?? "Sans paroisse",
    };
  });
}

// Quelques dizaines de lieux : comparés ici, sans accents ni casse, comme dans l'annuaire public.
async function searchTerritory(context: AdminContext, text: string) {
  const [parishes, deaneries] = await Promise.all([
    prisma.paroisse.findMany({ where: { id: { in: context.parishIds }, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, ville: { select: { name: true } }, doyenne: { select: { name: true } } } }),
    prisma.doyenne.findMany({ where: scopedDeaneryWhere(context), orderBy: { name: "asc" }, select: { id: true, name: true, _count: { select: { paroisses: { where: { isActive: true } } } } } }),
  ]);
  const needle = normalizeSearchText(text);
  return {
    parishes: parishes
      .filter((parish) => matchesDirectoryQuery(text, { parish: parish.name, ville: parish.ville.name, doyenne: parish.doyenne.name }))
      .slice(0, LIMIT)
      .map((parish) => ({ id: parish.id, title: parish.name, detail: `${parish.ville.name} · Doyenné ${stripDeaneryPrefix(parish.doyenne.name)}` })),
    deaneries: deaneries
      .filter((deanery) => normalizeSearchText(deanery.name).includes(needle))
      .slice(0, LIMIT)
      .map((deanery) => ({ id: deanery.id, title: `Doyenné ${stripDeaneryPrefix(deanery.name)}`, detail: plural(deanery._count.paroisses, "paroisse") })),
  };
}

async function searchActivities(context: AdminContext, text: string): Promise<AdminSearchHit[]> {
  const scopes = await resolveActivityScopes(context);
  if (!scopes.length) return [];
  const activities = await prisma.activity.findMany({
    where: { OR: scopes, AND: text.split(/\s+/).map((word) => ({ name: { contains: word, mode: "insensitive" as const } })) },
    orderBy: { startDate: "desc" },
    take: LIMIT,
    select: { id: true, name: true, startDate: true, location: true, activityType: { select: { name: true } } },
  });
  return activities.map((activity) => ({
    id: activity.id,
    title: activity.name,
    detail: [activity.activityType.name, activity.startDate.toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" }), activity.location].filter(Boolean).join(" · "),
  }));
}
