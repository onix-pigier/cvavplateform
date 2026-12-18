import { assertTestDatabaseUrl, loadTestEnvironment } from "./test-db-guard";

const EXPECTED_MODES = [
  { name: "Camp", defaultRosterMode: "EXPLICIT" },
  { name: "Pèlerinage", defaultRosterMode: "EXPLICIT" },
  { name: "Sortie", defaultRosterMode: null },
  { name: "Cérémonie", defaultRosterMode: null },
  { name: "Réunion", defaultRosterMode: null },
  { name: "Formation", defaultRosterMode: null },
  { name: "Retraite", defaultRosterMode: null },
  { name: "Action sociale", defaultRosterMode: null },
  { name: "Compétition", defaultRosterMode: null },
  { name: "Animation", defaultRosterMode: null },
] as const;

async function main() {
  // Load and validate the test URL before importing/initializing the DB client.
  loadTestEnvironment();
  const databaseUrl = assertTestDatabaseUrl();

  let prisma: (typeof import("../lib/prisma"))["prisma"] | undefined;

  try {
    // This project client uses PrismaPg and prisma/schema.prisma's generated model.
    ({ prisma } = await import("../lib/prisma"));

    const verified = await prisma.$transaction(
      async (tx) => {
        const names = EXPECTED_MODES.map(({ name }) => name);
        const existing = await tx.activityType.findMany({
          where: { name: { in: names } },
          select: { name: true },
        });

        const counts = new Map<string, number>();
        for (const { name } of existing) {
          counts.set(name, (counts.get(name) ?? 0) + 1);
        }

        const invalidNames = names.filter((name) => counts.get(name) !== 1);
        if (existing.length !== EXPECTED_MODES.length || invalidNames.length > 0) {
          throw new Error(
            `Transaction annulée : les 10 ActivityType attendus doivent exister exactement une fois. ` +
              `Nombre trouvé : ${existing.length}; noms invalides : ${invalidNames.join(", ") || "aucun"}.`,
          );
        }

        for (const { name, defaultRosterMode } of EXPECTED_MODES) {
          await tx.activityType.update({
            where: { name },
            data: { defaultRosterMode },
          });
        }

        const reread = await tx.activityType.findMany({
          where: { name: { in: names } },
          select: { name: true, defaultRosterMode: true },
        });

        const actualByName = new Map(reread.map((activityType) => [activityType.name, activityType.defaultRosterMode]));
        const mismatches = EXPECTED_MODES.filter(
          ({ name, defaultRosterMode }) =>
            reread.filter((activityType) => activityType.name === name).length !== 1 ||
            actualByName.get(name) !== defaultRosterMode,
        );

        if (reread.length !== EXPECTED_MODES.length || mismatches.length > 0) {
          throw new Error(
            `Transaction annulée : vérification des valeurs échouée pour ${mismatches.map(({ name }) => name).join(", ") || "le nombre de lignes"}.`,
          );
        }

        return reread;
      },
      { isolationLevel: "Serializable" },
    );

    console.log(
      `Synchronisation vérifiée sur app_test (${databaseUrl.hostname}:${databaseUrl.port}) : ${verified.length} ActivityType.`,
    );
    for (const { name, defaultRosterMode } of verified) {
      console.log(`${name}: ${defaultRosterMode ?? "NULL"}`);
    }
  } finally {
    await prisma?.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Échec de la synchronisation des modes de roster.");
  process.exitCode = 1;
});
