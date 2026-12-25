import { headers } from "next/headers";
import { getAdminContext, type AdminContext } from "@/lib/admin/context";
import { currentPlace } from "@/lib/admin/nav";
import { getActivityRegistry, getDashboardAnalytics, getPersonRegistry, parsePeriod } from "@/lib/admin/portal-data";
import { getSession } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { toCsv } from "@/lib/csv";
import { FORBIDDEN, jsonError, UNAUTHENTICATED } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { deaneryLabel, formatDate, personStatusBadges } from "@/components/admin/format";
import { ActivitiesForbiddenError, ActivitiesValidationError, listActivityPresences } from "@/modules/activities/service";

export const dynamic = "force-dynamic";

type Table = (string | number | null | undefined)[][];
const ALL = 1_000_000;
const activityStatuses: Record<string, string> = { PLANNED: "Planifiée", ONGOING: "En cours", COMPLETED: "Terminée", ARCHIVED: "Archivée" };
const presenceStatuses: Record<string, string> = { PRESENT: "Présent", ABSENT: "Absent", EXCUSED: "Excusé", LATE: "En retard" };

/** Mêmes lectures, donc mêmes droits, que les écrans. Null : lecture refusée. Ni téléphone, ni adresse, ni date de naissance. */
const exports: Record<string, (context: AdminContext, search: URLSearchParams) => Promise<Table | null>> = {
  async membres(context, search) {
    const filter = (name: string) => search.get(name) || undefined;
    const result = await getPersonRegistry(context, { query: filter("q"), membership: filter("membership"), fonction: filter("fonction"), deaneryId: filter("deaneryId"), parishId: filter("parishId"), branch: filter("branch"), qualification: filter("qualification"), access: filter("access"), status: filter("status"), pageSize: ALL });
    return result && [
      ["Nom", "Prénom", "Numéro de membre", "Paroisse", "Section", "Équipe", "Fonction", "Branche", "Formation", "État de la fiche"],
      ...result.people.map((person) => {
        const membership = person.memberships[0];
        return [person.lastName, person.firstName, person.account?.username, membership?.paroisse.name, membership?.section.name, membership?.team?.name, person.mandatesHeld.map((item) => item.fonction.label).join(", "), person.gradeHistory[0]?.grade.name, person.chefQualifications[0]?.code, personStatusBadges[person.status].label];
      }),
    ];
  },
  async activites(context, search) {
    const result = await getActivityRegistry(context, parsePeriod(search), 1, ALL);
    return result && [
      ["Activité", "Type", "Début", "Fin", "Lieu", "État", "Personnes pointées"],
      ...result.items.map((item) => [item.name, item.activityType.name, formatDate(item.startDate), formatDate(item.endDate), item.location, activityStatuses[item.status], item._count.presences]),
    ];
  },
  async statistiques(context, search) {
    const analytics = await getDashboardAnalytics(context, parsePeriod(search));
    return analytics && [
      ["Période", "Nouveaux membres", "Activités", "Présences"],
      ...analytics.series.map((point) => [point.detail, point.memberships, point.activities, point.presences]),
      [],
      ["Doyenné", "Paroisses", "Membres actifs"],
      ...analytics.deaneryBreakdown.map((item) => [deaneryLabel(item.name), item.parishes, item.members]),
    ];
  },
  async appel(_context, search) {
    const { members } = await listActivityPresences(search.get("id") ?? "");
    return [
      ["Nom", "Prénom", "Paroisse", "Section", "Équipe", "Présence", "Motif"],
      ...members.map((member) => [member.lastName, member.firstName, member.parish, member.section, member.team, member.status ? presenceStatuses[member.status] ?? member.status : "Non pointé", member.justification]),
    ];
  },
};

// GET /api/exports/{membres|activites|statistiques|appel} — le tableau de l'écran, en CSV.
export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const session = await getSession();
  if (!session) return UNAUTHENTICATED();
  const { kind } = await params;
  const build = Object.hasOwn(exports, kind) ? exports[kind] : undefined;
  if (!build) return jsonError("NOT_FOUND", "Cet export n’existe pas.", 404, request);
  const search = new URL(request.url).searchParams;
  const context = session.authMethod === "RECOVERY" ? null : await getAdminContext(session, search.get("role") ?? "", search.get("scopeId") ?? "");
  if (!context) return FORBIDDEN();

  let table: Table | null;
  try {
    table = await build(context, search);
  } catch (error) {
    if (error instanceof ActivitiesForbiddenError) return FORBIDDEN();
    if (error instanceof ActivitiesValidationError) return jsonError("NOT_FOUND", "Activité introuvable.", 404, request);
    throw error;
  }
  if (!table) return FORBIDDEN();

  await prisma.auditLog.create({ data: { accountId: session.accountId, action: "EXPORT_DATA", entityType: "EXPORT", entityId: search.get("id") ?? context.assignment.scopeId ?? kind, after: { kind, place: currentPlace(context), rows: table.length - 1 }, ipAddress: clientIp(await headers()) } });
  return new Response(toCsv(table), { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="cvav-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`,
    "Cache-Control": "no-store",
  } });
}
