import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";

// Invalidé à chaque ajout ou correction depuis le panel.
export const PUBLIC_DIRECTORY_TAG = "public-directory";

export type PublicPlaceType = "DIOCESE" | "DOYENNE" | "PAROISSE";

const imageSource = (id: string | null) => id && `/api/public/photos/${id}`;

/** Ce qu'un lieu a choisi de publier. Rien n'est inventé : un champ vide ne s'affiche pas. */
export const getPublicPage = unstable_cache(
  async (scopeType: PublicPlaceType, scopeId: string) => {
    const [page, leaders] = await Promise.all([
      prisma.publicPage.findUnique({ where: { scopeType_scopeId: { scopeType, scopeId } }, omit: { updatedAt: true } }),
      prisma.publicLeader.findMany({ where: { scopeType, scopeId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, role: true, photoId: true } }),
    ]);
    return {
      presentation: page?.presentation ?? null,
      meetings: page?.meetings ?? null,
      phone: page?.phone ?? null,
      email: page?.email ?? null,
      cover: imageSource(page?.coverId ?? null),
      teamPhoto: imageSource(page?.teamPhotoId ?? null),
      leaders: leaders.map(({ photoId, ...leader }) => ({ ...leader, photo: imageSource(photoId) })),
    };
  },
  ["public-page"],
  { revalidate: 300, tags: [PUBLIC_DIRECTORY_TAG] },
);

export type PublicPageContent = Awaited<ReturnType<typeof getPublicPage>>;

/** Photos de couverture envoyées depuis le panel, par identifiant de lieu. */
export async function uploadedCovers(scopeType: PublicPlaceType, scopeIds: string[]) {
  const pages = await prisma.publicPage.findMany({ where: { scopeType, scopeId: { in: scopeIds }, coverId: { not: null } }, select: { scopeId: true, coverId: true } });
  return new Map(pages.map((page) => [page.scopeId, imageSource(page.coverId)!]));
}
