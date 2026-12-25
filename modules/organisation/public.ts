import { cache } from "react";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PUBLIC_DIRECTORY_TAG, uploadedCovers } from "@/modules/organisation/public-page";
import { getParishCoverPhoto } from "@/lib/portal/public-photos";
import { summarizeDirectory, type PublicDirectorySummary } from "@/lib/portal/directory";

export const DALOA_DIOCESE_ID = "diocese-daloa";

// cache (React) : generateMetadata et la page partagent la même lecture par requête.
/** Fiche doyenné : paroisses et nombre d'équipes actives, sans aucune personne. */
export const getPublicDoyenne = cache(async (id: string) => {
  const doyenne = await prisma.doyenne.findFirst({
    where: { id, dioceseId: DALOA_DIOCESE_ID, isActive: true },
    select: {
      id: true,
      name: true,
      paroisses: {
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          confidence: true,
          ville: { select: { name: true } },
          sections: { where: { isActive: true }, select: { _count: { select: { teams: { where: { isActive: true } } } } } },
        },
        orderBy: { name: "asc" },
      },
    },
  });
  if (!doyenne) return null;
  const covers = await uploadedCovers("PAROISSE", doyenne.paroisses.map((parish) => parish.id));
  return {
    ...doyenne,
    paroisses: doyenne.paroisses.map(({ sections, ...parish }) => ({
      ...parish,
      cover: covers.get(parish.id) ?? getParishCoverPhoto(parish.id),
      teamCount: sections.reduce((total, section) => total + section._count.teams, 0),
    })),
  };
});

export const getPublicParoisse = cache(async (id: string) => {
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
                where: { endedAt: null },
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
});

/**
 * Index léger de l'annuaire, sans équipes ni personnes : doyennés et paroisses
 * (nom, ville, niveau de confiance). Mis en cache 5 minutes.
 */
export const getPublicDirectoryIndex = unstable_cache(
  async () => {
    const doyennes = await prisma.doyenne.findMany({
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
    });
    const [deaneryCovers, parishCovers] = await Promise.all([
      uploadedCovers("DOYENNE", doyennes.map((doyenne) => doyenne.id)),
      uploadedCovers("PAROISSE", doyennes.flatMap((doyenne) => doyenne.paroisses.map((parish) => parish.id))),
    ]);
    return doyennes.map((doyenne) => ({
      ...doyenne,
      cover: deaneryCovers.get(doyenne.id) ?? null,
      paroisses: doyenne.paroisses.map((parish) => ({ ...parish, cover: parishCovers.get(parish.id) ?? getParishCoverPhoto(parish.id) })),
    }));
  },
  ["public-directory-index"],
  { revalidate: 300, tags: [PUBLIC_DIRECTORY_TAG] },
);

export type PublicDirectoryIndex = Awaited<ReturnType<typeof getPublicDirectoryIndex>>;

/** Résumé de l'annuaire (landing, vue bento) : villes, comptes par niveau de confiance et couverture. */
export async function getPublicDirectorySummary(): Promise<PublicDirectorySummary> {
  return summarizeDirectory(await getPublicDirectoryIndex());
}
