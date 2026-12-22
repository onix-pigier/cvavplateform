import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { scopedDeaneryWhere } from "@/lib/admin/territory";
import { assertAdminRead, type AdminScope } from "@/lib/admin/portal-data";

export type Headcount = { total: number; branches: { gradeId: string; code: string; name: string; count: number }[]; withoutBranch: number };

type CountRow = { level: number; parishId: string | null; deaneryId: string | null; gradeId: string | null; count: number };

/**
 * Membres actifs par lieu et par branche, en une requête pour tous les niveaux.
 * Une personne compte une fois par lieu, dans sa branche en cours : la somme fait toujours le total.
 */
async function countMembers(parishIds: string[]) {
  const [rows, grades] = await Promise.all([
    parishIds.length ? prisma.$queryRaw<CountRow[]>`
      WITH members AS (
        SELECT DISTINCT m."personId", m."paroisseId", p."doyenneId", (
          SELECT h."gradeId" FROM "grade_histories" h
          WHERE h."personId" = m."personId" AND h."endedAt" IS NULL
          ORDER BY h."obtainedAt" DESC, h."id" LIMIT 1
        ) AS "gradeId"
        FROM "memberships" m
        JOIN "persons" pe ON pe."id" = m."personId" AND pe."status" = 'ACTIVE'
        JOIN "paroisses" p ON p."id" = m."paroisseId"
        WHERE m."isActive" AND m."paroisseId" IN (${Prisma.join(parishIds)})
      )
      SELECT GROUPING("paroisseId", "doyenneId") AS level, "paroisseId" AS "parishId", "doyenneId" AS "deaneryId", "gradeId", COUNT(DISTINCT "personId")::int AS count
      FROM members
      GROUP BY GROUPING SETS (("paroisseId", "gradeId"), ("doyenneId", "gradeId"), ("gradeId"))` : [],
    prisma.grade.findMany({ orderBy: { order: "asc" }, select: { id: true, code: true, name: true, isActive: true } }),
  ]);
  // GROUPING() : 1 = ligne de paroisse, 2 = ligne de doyenné, 3 = ensemble du périmètre.
  const headcount = (level: number, id?: string): Headcount => {
    const own = rows.filter((row) => row.level === level && (level === 3 || (level === 1 ? row.parishId : row.deaneryId) === id));
    const countOf = (gradeId: string | null) => own.find((row) => row.gradeId === gradeId)?.count ?? 0;
    return {
      total: own.reduce((sum, row) => sum + row.count, 0),
      branches: grades.map((grade) => ({ gradeId: grade.id, code: grade.code, name: grade.name, count: countOf(grade.id), isActive: grade.isActive }))
        .filter((branch) => branch.isActive || branch.count > 0)
        .map(({ gradeId, code, name, count }) => ({ gradeId, code, name, count })),
      withoutBranch: countOf(null),
    };
  };
  return { all: () => headcount(3), deanery: (id: string) => headcount(2, id), parish: (id: string) => headcount(1, id) };
}

export async function getDeaneryHeadcounts(context: AdminScope): Promise<{ total: Headcount; deaneries: { id: string; name: string; parishCount: number; headcount: Headcount }[] }> {
  const allowed = await assertAdminRead(context, "ORGANISATION");
  const parishIds = allowed ? context.parishIds : [];
  const [counts, deaneries] = await Promise.all([
    countMembers(parishIds),
    allowed ? prisma.doyenne.findMany({ where: scopedDeaneryWhere(context), orderBy: { name: "asc" }, select: { id: true, name: true, _count: { select: { paroisses: { where: { id: { in: parishIds } } } } } } }) : [],
  ]);
  return {
    total: counts.all(),
    deaneries: deaneries.map(({ id, name, _count }) => ({ id, name, parishCount: _count.paroisses, headcount: counts.deanery(id) })),
  };
}

/** Null hors périmètre ; une paroisse ne voit pas l'effectif de tout son doyenné. */
export async function getDeaneryDetail(context: AdminScope, deaneryId: string): Promise<{ id: string; name: string; headcount: Headcount; parishes: { id: string; name: string; city: string; headcount: Headcount }[] } | null> {
  if (!["DIOCESE", "DOYENNE"].includes(context.assignment.scopeType) || !(await assertAdminRead(context, "ORGANISATION"))) return null;
  const deanery = await prisma.doyenne.findFirst({
    where: { AND: [{ id: deaneryId }, scopedDeaneryWhere(context)] },
    select: { id: true, name: true, paroisses: { where: { id: { in: context.parishIds } }, orderBy: { name: "asc" }, select: { id: true, name: true, ville: { select: { name: true } } } } },
  });
  if (!deanery) return null;
  const counts = await countMembers(deanery.paroisses.map(({ id }) => id));
  return {
    id: deanery.id, name: deanery.name, headcount: counts.all(),
    parishes: deanery.paroisses.map(({ id, name, ville }) => ({ id, name, city: ville.name, headcount: counts.parish(id) })),
  };
}

export async function getParishDetail(context: AdminScope, parishId: string): Promise<{ id: string; name: string; city: string; deanery: { id: string; name: string }; headcount: Headcount } | null> {
  if (!context.parishIds.includes(parishId) || !(await assertAdminRead(context, "ORGANISATION"))) return null;
  const [parish, counts] = await Promise.all([
    prisma.paroisse.findUnique({ where: { id: parishId }, select: { id: true, name: true, ville: { select: { name: true } }, doyenne: { select: { id: true, name: true } } } }),
    countMembers([parishId]),
  ]);
  return parish && { id: parish.id, name: parish.name, city: parish.ville.name, deanery: parish.doyenne, headcount: counts.all() };
}

/** Paroisses du périmètre, rangées par doyenné, pour choisir où inscrire un membre. */
export async function getParishOptions(context: AdminScope): Promise<{ deaneryId: string; deaneryName: string; parishes: { id: string; name: string }[] }[]> {
  const deaneries = await prisma.doyenne.findMany({
    where: { paroisses: { some: { id: { in: context.parishIds } } } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, paroisses: { where: { id: { in: context.parishIds } }, orderBy: { name: "asc" }, select: { id: true, name: true } } },
  });
  return deaneries.map(({ id, name, paroisses }) => ({ deaneryId: id, deaneryName: name, parishes: paroisses }));
}
