import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";

// À invalider via revalidateTag quand l'admin pourra modifier ces données.
export const PUBLIC_ACTIVITY_TYPES_TAG = "public-activity-types";

/**
 * Libellés des types d'activité, lus dans la table activity_types et triés.
 * Le modèle n'a pas de champ « actif » : tous les types sont renvoyés.
 */
export const getPublicActivityTypes = unstable_cache(
  async (): Promise<string[]> => {
    const types = await prisma.activityType.findMany({ select: { name: true } });
    return types.map((type) => type.name).sort((a, b) => a.localeCompare(b, "fr"));
  },
  ["public-activity-types"],
  { revalidate: 300, tags: [PUBLIC_ACTIVITY_TYPES_TAG] },
);
