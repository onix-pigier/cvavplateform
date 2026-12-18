import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { summarizeDirectory, type PublicDirectorySummary } from "@/lib/portal/directory";

export const DALOA_DIOCESE_ID = "diocese-daloa";

// À invalider via revalidateTag quand l'admin pourra modifier ces données.
export const PUBLIC_DIRECTORY_TAG = "public-directory";

export async function getPublicDoyenne(id: string) {
  return prisma.doyenne.findFirst({
    where: { id, dioceseId: DALOA_DIOCESE_ID, isActive: true },
    include: {
      diocese: true,
      paroisses: {
        where: { isActive: true },
        include: {
          ville: true,
          sections: {
            where: { isActive: true },
            include: {
              teams: {
                where: { isActive: true },
                include: {
                  leaderships: {
                    orderBy: { pastoralYear: "desc" },
                    include: { person: { select: { id: true, firstName: true, lastName: true, status: true } } },
                  },
                },
                orderBy: { name: "asc" },
              },
            },
            orderBy: { name: "asc" },
          },
        },
        orderBy: { name: "asc" },
      },
    },
  });
}

export async function getPublicParoisse(id: string) {
  const paroisse = await prisma.paroisse.findFirst({
    where: { id, isActive: true, doyenne: { dioceseId: DALOA_DIOCESE_ID, isActive: true } },
    include: {
      ville: true,
      doyenne: { include: { diocese: true } },
      sections: {
        where: { isActive: true },
        include: {
          teams: {
            where: { isActive: true },
            include: {
              leaderships: {
                orderBy: { pastoralYear: "desc" },
                include: { person: { select: { id: true, firstName: true, lastName: true, status: true } } },
              },
            },
            orderBy: { name: "asc" },
          },
        },
        orderBy: { name: "asc" },
      },
    },
  });

  if (!paroisse) return null;

  const activities = await prisma.activity.findMany({
    where: {
      scopeType: "PAROISSE",
      scopeId: paroisse.id,
      status: { in: ["PLANNED", "ONGOING", "COMPLETED"] },
      OR: [
        { authorizationRequired: false },
        { authorizingRequest: { is: { status: "APPROVED" } } },
      ],
    },
    include: { activityType: true },
    orderBy: { startDate: "desc" },
    take: 12,
  });

  return { ...paroisse, activities };
}

/**
 * Index léger de l'annuaire, sans équipes ni personnes : doyennés et paroisses
 * (nom, ville, niveau de confiance). Mis en cache 5 minutes.
 */
export const getPublicDirectoryIndex = unstable_cache(
  async () => prisma.doyenne.findMany({
    where: { dioceseId: DALOA_DIOCESE_ID, isActive: true },
    select: {
      id: true,
      name: true,
      paroisses: {
        where: { isActive: true },
        select: { id: true, name: true, confidence: true, ville: { select: { name: true } } },
        orderBy: { name: "asc" },
      },
    },
    orderBy: { name: "asc" },
  }),
  ["public-directory-index"],
  { revalidate: 300, tags: [PUBLIC_DIRECTORY_TAG] },
);

export type PublicDirectoryIndex = Awaited<ReturnType<typeof getPublicDirectoryIndex>>;

/** Résumé de l'annuaire (landing, vue bento) : villes, comptes par niveau de confiance et couverture. */
export async function getPublicDirectorySummary(): Promise<PublicDirectorySummary> {
  return summarizeDirectory(await getPublicDirectoryIndex());
}
