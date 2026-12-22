/**
 * Seed CVAV Platform — V1 strictement mono-diocèse (Daloa).
 *
 * Données organisationnelles sourcées de "Référentiel — Diocèse de Daloa &
 * CV-AV" (octobre 2026). Chaque Paroisse porte son niveau de confiance réel
 * (CONFIRMED_CURRENT / OFFICIAL_HISTORICAL / HISTORICAL_TO_VERIFY /
 * TO_DOCUMENT) — on ne publie jamais une donnée non vérifiée comme actuelle
 * (règle explicite du référentiel source, §8).
 *
 * Les villes principales sont rattachées à leur région administrative. Les
 * villages Bazra et Bozi sont classés par proximité avec leur zone pastorale ;
 * leur rattachement administratif précis reste à recouper.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, DataConfidence, GradeCategory, Prisma } from "../lib/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const HS = "Haut-Sassandra";
const MA = "Marahoué";

async function main() {
  // ==========================================================================
  // ORGANISATION — Diocèse de Daloa (V1 : unique instance)
  // ==========================================================================
  const diocese = await prisma.diocese.upsert({
    where: { id: "diocese-daloa" },
    update: {},
    create: { id: "diocese-daloa", name: "Diocèse de Daloa" },
  });

  const villes = [
    ["Daloa", HS], ["Gboguhé", HS], ["Vavoua", HS], ["Bahoulifla", HS], ["Bazra", HS],
    ["Dania", HS], ["Dananon", HS], ["Pelezi", HS], ["Issia", HS],
    ["Saïoua", HS], ["Boguédia", HS], ["Iboguhé", HS], ["Guessabo", HS],
    ["Zoukougbeu", HS], ["Sinfra", MA], ["Gadouan", MA], ["Kononfla", MA],
    ["Bouaflé", MA], ["Gonaté", MA], ["Bonon", MA], ["Bozi", MA], ["Zuénoula", MA],
    ["Gohitafla", MA], ["Sucrivoire", MA],
  ] as const;

  const villeByName = new Map<string, string>();
  for (const [name, region] of villes) {
    const v = await prisma.ville.upsert({
      where: { id: `ville-${slug(name)}` },
      update: { name, region },
      create: { id: `ville-${slug(name)}`, name, region },
    });
    villeByName.set(name, v.id);
  }

  const doyennesData = [
    "Doyenné Mgr Alphonse Kirmann",
    "Doyenné Louis Blé",
    "Doyenné Père Jean Meynier",
    "Doyenné Père Paul Pageaud",
    "Doyenné Père Alfred Dufour",
    "Doyenné Mgr Pierre-Marie Coty",
    "Doyenné Jean-Paul Benoît",
    "Doyenné Mgr Maurice Konan Kouassi",
    "Doyenné Mgr Pierre Rouanet",
  ];

  const doyenneByName = new Map<string, string>();
  for (const name of doyennesData) {
    const d = await prisma.doyenne.upsert({
      where: { id: `doyenne-${slug(name)}` },
      update: {},
      create: { id: `doyenne-${slug(name)}`, name, dioceseId: diocese.id },
    });
    doyenneByName.set(name, d.id);
  }

  interface ParoisseSeed {
    /** ID stable conservé lorsqu'une paroisse déjà seedée change de libellé. */
    id?: string;
    name: string;
    ville: string;
    confidence: DataConfidence;
    source: string;
    sourceDate?: string;
  }

  const TABLEAU_2020_2021 = "Document diocésain Affectations, Mutations et Nominations 2020-2021 (diocesedaloa.net)";
  const TABLEAU_2015_2016 = "Page diocésaine Affectations, Mutations et Nominations, année pastorale 2015-2016 (diocesedaloa.net)";
  const CVAV_FORMATION_2026 = "Document de mandat / formation CV-AV, avril 2026 (Doyenné Kirmann)";

  const paroissesParDoyenne: Record<string, ParoisseSeed[]> = {
    "Doyenné Mgr Alphonse Kirmann": [
      { name: "Cathédrale Christ-Roi", ville: "Daloa", confidence: "CONFIRMED_CURRENT", source: CVAV_FORMATION_2026, sourceDate: "2026-04-02" },
      { name: "Saint-Marc des Belles-Côtes", ville: "Daloa", confidence: "CONFIRMED_CURRENT", source: CVAV_FORMATION_2026, sourceDate: "2026-04-02" },
      { name: "Saint-Jean-Paul II Huberson", ville: "Daloa", confidence: "CONFIRMED_CURRENT", source: CVAV_FORMATION_2026, sourceDate: "2026-04-02" },
      { id: "paroisse-doyenne-mgr-alphonse-kirmann-saint-joseph-de-belleville", name: "Saint-Joseph Charpentier de Belleville", ville: "Daloa", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Saint-Bernard", ville: "Gboguhé", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },

    ],
    "Doyenné Louis Blé": [
      { id: "paroisse-doyenne-louis-ble-sainte-helene-tazibouo-ii", name: "Notre-Dame du Rosaire — Tazibouo II", ville: "Daloa", confidence: "OFFICIAL_HISTORICAL", source: `Nom actuel confirmé par l'équipe CV-AV le 19/12/2026 ; « Sainte-Hélène Tazibouo II » au ${TABLEAU_2020_2021}`, sourceDate: "2020-07-15" },
      { name: "Saint-Joseph Mukasa Labia", ville: "Daloa", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Sainte-Cécile — Orly II", ville: "Daloa", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { id: "paroisse-doyenne-louis-ble-sainte-therese-abattoir-ii", name: "Sainte-Thérèse-de-l'Enfant-Jésus — Abattoir II", ville: "Daloa", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Sainte-Rita — Ancien corridor Issia", ville: "Daloa", confidence: "CONFIRMED_CURRENT", source: "Activités diocésaines récentes confirmant l'existence pastorale de Sainte-Rita de Daloa" },
      { name: "Saint-Raphaël-Archange — Camp militaire", ville: "Daloa", confidence: "CONFIRMED_CURRENT", source: "Activités diocésaines récentes confirmant l'existence pastorale de Saint-Raphaël-Archange de Daloa" },
    ],
    "Doyenné Père Jean Meynier": [
      { name: "Sainte-Bernadette", ville: "Bahoulifla", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Cœur Immaculé de Marie", ville: "Vavoua", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Notre-Dame de la Tendresse", ville: "Dania", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Saint-Jean-Baptiste", ville: "Dananon", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Sacré-Cœur", ville: "Vavoua", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Saint-Esprit", ville: "Bazra", confidence: "HISTORICAL_TO_VERIFY", source: "Non retrouvée dans les pages lisibles du document diocésain 2020-2021 (doyenné Père Jean Meynier, n° 17 à 22) — à recouper" },
      { name: "Saint-Étienne", ville: "Pelezi", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
    ],
    "Doyenné Père Paul Pageaud": [
      { name: "Notre-Dame de Lourdes", ville: "Issia", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Saint-Kizito", ville: "Issia", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Saint-Jacques", ville: "Saïoua", confidence: "CONFIRMED_CURRENT", source: "Activités diocésaines récentes confirmant l'existence pastorale de Saint-Jacques de Saïoua" },
      { name: "Saint-Pierre-Apôtre", ville: "Boguédia", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Sainte-Famille", ville: "Issia", confidence: "CONFIRMED_CURRENT", source: "Activités diocésaines récentes confirmant l'existence pastorale de Sainte-Famille d'Issia" },
    ],
    "Doyenné Père Alfred Dufour": [
      { name: "Saint-Jean-Marie Vianney", ville: "Iboguhé", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Notre-Dame de l'Immaculée Conception", ville: "Guessabo", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Saint-François-Xavier", ville: "Zoukougbeu", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
    ],
    "Doyenné Mgr Pierre-Marie Coty": [
      { name: "Saint-Michel-Archange", ville: "Sinfra", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Saint-Maurice", ville: "Gadouan", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Notre-Dame de l'Assomption", ville: "Kononfla", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021 },
      { name: "Saint-Benoît", ville: "Sinfra", confidence: "CONFIRMED_CURRENT", source: `Activités diocésaines récentes confirmant l'existence pastorale de Saint-Benoît de Sinfra ; quasi-paroisse en fondation au ${TABLEAU_2020_2021} (n° 41) ; rattachement au doyenné Mgr Pierre-Marie Coty confirmé par l'équipe CV-AV le 19/12/2026` },
      // « Saint-Benoît (quasi-paroisse en fondation) », n° 41 du document 2020-2021, est la même paroisse :
      // fusionnée par la migration 20261219150000_fusion_saint_benoit_sinfra (décision de l'équipe CV-AV, 19/12/2026).
    ],
    "Doyenné Jean-Paul Benoît": [
      { name: "Sainte-Marie Mère de Dieu", ville: "Daloa", confidence: "CONFIRMED_CURRENT", source: "Activités diocésaines récentes confirmant l'existence pastorale de Sainte-Marie Mère de Dieu de Daloa" },
      { name: "Saint-Martin", ville: "Daloa", confidence: "CONFIRMED_CURRENT", source: "Activités diocésaines récentes confirmant l'existence pastorale de Saint-Martin de Daloa" },
      { name: "Saint-Luc", ville: "Daloa", confidence: "CONFIRMED_CURRENT", source: "Activités diocésaines récentes confirmant l'existence pastorale de Saint-Luc de Daloa" },
      // id figé : il dérivait de l'ancienne orthographe « Lwangea ».
      { id: "paroisse-doyenne-jean-paul-benoit-saint-charles-lwangea-sapia", name: "Saint-Charles-Lwanga — Sapia", ville: "Daloa", confidence: "CONFIRMED_CURRENT", source: "Activités diocésaines récentes confirmant l'existence pastorale de Saint-Charles-Lwanga de Daloa" },
    ],
    "Doyenné Mgr Maurice Konan Kouassi": [
      { name: "Saint-François d'Assise", ville: "Bonon", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021, sourceDate: "2020-07-15" },
      { name: "Saint-Augustin", ville: "Bouaflé", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021, sourceDate: "2020-07-15" },
      { name: "Divine Miséricorde", ville: "Bouaflé", confidence: "OFFICIAL_HISTORICAL", source: `${TABLEAU_2015_2016}, secteur Mgr Maurice Konan Kouassi ; absente des pages lisibles du document 2020-2021`, sourceDate: "2015-09-01" },
      { name: "Sainte-Joséphine Bakhita", ville: "Bozi", confidence: "OFFICIAL_HISTORICAL", source: TABLEAU_2020_2021, sourceDate: "2020-07-15" },
      // Rattachement confirmé par l'équipe CV-AV le 2026-12-18 (était aussi listée, à tort, dans le doyenné Jean-Paul Benoît).
      { id: "paroisse-doyenne-mgr-maurice-konan-kouassi-saint-jean", name: "Saint-Jean", ville: "Gonaté", confidence: "CONFIRMED_CURRENT", source: "Activités diocésaines récentes confirmant l'existence pastorale de Saint-Jean de Gonaté ; rattachement au doyenné Mgr Maurice Konan Kouassi confirmé par l'équipe CV-AV", sourceDate: "2026-12-18" },
    ],
    "Doyenné Mgr Pierre Rouanet": [
      { name: "Saint-Matthieu", ville: "Sucrivoire", confidence: "OFFICIAL_HISTORICAL", source: `${TABLEAU_2015_2016}, secteur Mgr Rouanet ; rattachement au doyenné en 2026 à confirmer`, sourceDate: "2015-09-01" },
      { name: "Sainte-Marie", ville: "Zuénoula", confidence: "OFFICIAL_HISTORICAL", source: `${TABLEAU_2015_2016}, secteur Mgr Rouanet ; rattachement au doyenné en 2026 à confirmer`, sourceDate: "2015-09-01" },
      { name: "Saint-Paul", ville: "Gohitafla", confidence: "OFFICIAL_HISTORICAL", source: `${TABLEAU_2015_2016}, secteur Mgr Rouanet ; rattachement au doyenné en 2026 à confirmer`, sourceDate: "2015-09-01" },
    ],
  };

  for (const [doyenneName, paroisses] of Object.entries(paroissesParDoyenne)) {
    const doyenneId = doyenneByName.get(doyenneName)!;
    for (const p of paroisses) {
      const villeId = villeByName.get(p.ville);
      if (!villeId) throw new Error(`Ville inconnue: ${p.ville}`);
      const paroisseId = p.id ?? `paroisse-${slug(doyenneName)}-${slug(p.name)}`;
      await prisma.paroisse.upsert({
        where: { id: paroisseId },
        // Le diocèse corrige ses paroisses à l'écran : relancer le seed ne doit pas annuler ses choix.
        update: {},
        create: {
          id: paroisseId,
          name: p.name,
          doyenneId,
          villeId,
          confidence: p.confidence,
          source: p.source,
          sourceDate: p.sourceDate ? new Date(p.sourceDate) : null,
          // Une paroisse enregistrée a toujours sa section CV-AV.
          sections: { create: { id: `section-${paroisseId}`, name: "Section CV-AV" } },
        },
      });
    }
  }

  console.log(`Organisation : 1 diocèse, ${doyennesData.length} doyennés, ${villes.length} villes, ${
    Object.values(paroissesParDoyenne).reduce((n, arr) => n + arr.length, 0)
  } paroisses.`);

  // ==========================================================================
  // RBAC — Rôles (Volume 00 addendum) et Fonctions (D-079)
  // ==========================================================================
  const roles = [
    ["SUPER_ADMIN", "DIOCESE"],
    ["ADMIN_DOYENNE", "DOYENNE"],
    ["ADMIN_PAROISSE", "PAROISSE"],
    ["CHEF", "SECTION"],
    ["MILITANT", "SELF"],
    ["AUMONIER_DIOCESE", "DIOCESE"],
    ["AUMONIER_DOYENNE", "DOYENNE"],
    ["AUMONIER_PAROISSE", "PAROISSE"],
    ["PARRAIN_MARRAINE", "SECTION"],
    // Rôle réduit des sessions de secours des chefs, jamais attribué à un compte.
    ["CHEF_TERRAIN", "SECTION"],
  ] as const;
  for (const [code, scopeType] of roles) {
    await prisma.role.upsert({ where: { code }, update: {}, create: { code, scopeType } });
  }

  const fonctions = [
    ["TRESORIER", "Trésorier", true],
    ["SECRETAIRE", "Secrétaire", true],
    ["CHEF_SECTION", "Responsable", true],
    ["AUMONIER", "Aumônier", true],
    ["SOEUR_CONSEILLERE", "Sœur conseillère", false], // D-079 : pas de droit de vote
    ["REFERENT_SECURITE", "Référent Sécurité", false], // D-072 : fonction consultative bornée à une activité
    ["PRESIDENT", "Président", true],
    ["VICE_PRESIDENT", "Vice-Président", true],
    ["PARRAIN_MARRAINE", "Parrain / Marraine", false],
    ["COLLABORATEUR", "Collaborateur", false],
  ] as const;
  for (const [code, label, votingRight] of fonctions) {
    await prisma.fonction.upsert({ where: { code }, update: {}, create: { code, label, votingRight } });
  }

  // ==========================================================================
  // GRADES — Benjamin/Cadet/Aîné (militant), Meneur (D-076)
  // Âges par défaut uniquement (D-081), 100% reconfigurables sans code.
  // ==========================================================================
  const grades: { code: string; name: string; category: GradeCategory; order: number; conditions: object }[] = [
    { code: "BENJAMIN", name: "Benjamin", category: "MILITANT", order: 1, conditions: { ageMin: 5, ageMax: 8 } },
    { code: "CADET", name: "Cadet", category: "MILITANT", order: 2, conditions: { ageMin: 9, ageMax: 11 } },
    { code: "AINE", name: "Aîné", category: "MILITANT", order: 3, conditions: { ageMin: 12, ageMax: 15 } },
    { code: "MENEUR", name: "Meneur", category: "MENEUR", order: 4, conditions: { ageMin: 15, selectionParPairs: true } },
  ];
  for (const g of grades) {
    await prisma.grade.upsert({ where: { code: g.code }, update: {}, create: g });
  }
  // Rappel : ChefQualificationCode (AA → AC → AP → APHG, D-075) est un enum
  // Prisma natif, pas un référentiel administrable — car la séquence est
  // statutaire (CVAV-CI) et non propre à chaque diocèse, contrairement aux
  // grades militants.

  // ==========================================================================
  // ACTIVITÉS & DEMANDES — référentiels (Volume 04 §4.4 / §4.6)
  // ==========================================================================
  const activityTypes: { name: string; requiresValidation: boolean; requiresAuthorization: boolean; defaultRosterMode: "AUTOMATIC" | "EXPLICIT" | null }[] = [
    { name: "Réunion", requiresValidation: false, requiresAuthorization: false, defaultRosterMode: null },
    { name: "Camp", requiresValidation: true, requiresAuthorization: true, defaultRosterMode: "EXPLICIT" },
    { name: "Formation", requiresValidation: false, requiresAuthorization: false, defaultRosterMode: null },
    { name: "Retraite", requiresValidation: false, requiresAuthorization: false, defaultRosterMode: null },
    { name: "Sortie", requiresValidation: false, requiresAuthorization: false, defaultRosterMode: null },
    { name: "Action sociale", requiresValidation: false, requiresAuthorization: false, defaultRosterMode: null },
    { name: "Compétition", requiresValidation: false, requiresAuthorization: false, defaultRosterMode: null },
    { name: "Animation", requiresValidation: false, requiresAuthorization: false, defaultRosterMode: null },
    { name: "Pèlerinage", requiresValidation: true, requiresAuthorization: true, defaultRosterMode: "EXPLICIT" },
    { name: "Cérémonie", requiresValidation: true, requiresAuthorization: true, defaultRosterMode: null },
  ];
  for (const activityType of activityTypes) {
    await prisma.activityType.upsert({
      where: { name: activityType.name },
      update: {
        requiresValidation: activityType.requiresValidation,
        requiresAuthorization: activityType.requiresAuthorization,
        defaultRosterMode: activityType.defaultRosterMode,
      },
      create: activityType,
    });
  }

  // Hors activité, l'administrateur diocésain décide seul (décision du 20 décembre).
  const requestTypes: { name: string; generatesCertificate: boolean; code?: string }[] = [
    { name: "Attestation de fin de formation", generatesCertificate: true },
    { name: "Attestation de grade", generatesCertificate: true },
    { name: "Attestation de réussite", generatesCertificate: true },
    { name: "Attestation de fonction", generatesCertificate: true },
    { name: "Demande de cérémonie", generatesCertificate: false, code: "CEREMONY" },
    { name: "Demande de nomination", generatesCertificate: false },
    { name: "Demande exceptionnelle", generatesCertificate: false },
  ];
  for (const { name, ...type } of requestTypes) {
    const data = { ...type, requiredValidationLevel: "DIOCESE" as const };
    await prisma.requestType.upsert({ where: { name }, update: data, create: { name, ...data } });
  }

  const activityAuthorizationTypes = [
    { code: "ACTIVITY_AUTHORIZATION_PARISH", name: "Autorisation d’activité paroissiale", level: "PAROISSE" as const },
    { code: "ACTIVITY_AUTHORIZATION_DEANERY", name: "Autorisation d’activité de doyenné", level: "DOYENNE" as const },
    { code: "ACTIVITY_AUTHORIZATION_DIOCESE", name: "Autorisation d’activité diocésaine", level: "DIOCESE" as const },
  ];
  for (const requestType of activityAuthorizationTypes) {
    await prisma.requestType.upsert({
      where: { name: requestType.name },
      update: { code: requestType.code, requiredValidationLevel: requestType.level, generatesCertificate: false },
      create: { code: requestType.code, name: requestType.name, requiredValidationLevel: requestType.level, generatesCertificate: false },
    });
  }

  // ==========================================================================
  // MOTEUR RBAC — Ressources, Actions, Permissions de base (Volume 11 §11.5)
  // Sous-ensemble de démarrage ; le reste de la matrice s'ajoute en
  // administration, jamais en dur dans le code.
  // ==========================================================================
  const resources = ["PERSONNE", "APPARTENANCE", "MANDAT", "RESPONSABILITE_EQUIPE", "UTILISATEUR", "ORGANISATION", "ACTIVITE", "PRESENCE", "COTISATION", "DEMANDE", "ATTESTATION", "AUDIT", "FICHE_SANITAIRE", "CARTE_MEMBRE"];
  for (const code of resources) {
    await prisma.resource.upsert({ where: { code }, update: {}, create: { code, label: code } });
  }
  const actions = ["CREATE", "READ", "UPDATE", "VALIDATE", "REJECT", "ARCHIVE", "EXPORT", "ASSIGN", "SUSPEND", "REVOKE"];
  for (const code of actions) {
    await prisma.action.upsert({ where: { code }, update: {}, create: { code, label: code } });
  }

  const resourceId = async (code: string) => (await prisma.resource.findUniqueOrThrow({ where: { code } })).id;
  const actionId = async (code: string) => (await prisma.action.findUniqueOrThrow({ where: { code } })).id;
  const roleId = async (code: string) => (await prisma.role.findUniqueOrThrow({ where: { code } })).id;
  const fonctionId = async (code: string) => (await prisma.fonction.findUniqueOrThrow({ where: { code } })).id;

  const basePermissions: { role?: string; fonction?: string; resource: string; action: string; maxScopeType: "DIOCESE" | "DOYENNE" | "PAROISSE" | "SECTION" | "EQUIPE" | "SELF"; condition?: object }[] = [
    { role: "SUPER_ADMIN", resource: "PERSONNE", action: "READ", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "PERSONNE", action: "CREATE", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "PERSONNE", action: "UPDATE", maxScopeType: "DIOCESE" },
    { role: "ADMIN_DOYENNE", resource: "PERSONNE", action: "READ", maxScopeType: "DOYENNE" },
    { role: "ADMIN_DOYENNE", resource: "PERSONNE", action: "CREATE", maxScopeType: "DOYENNE" },
    { role: "ADMIN_DOYENNE", resource: "PERSONNE", action: "UPDATE", maxScopeType: "DOYENNE" },
    { role: "ADMIN_PAROISSE", resource: "PERSONNE", action: "READ", maxScopeType: "PAROISSE" },
    { role: "ADMIN_PAROISSE", resource: "PERSONNE", action: "CREATE", maxScopeType: "PAROISSE" },
    { role: "ADMIN_PAROISSE", resource: "PERSONNE", action: "UPDATE", maxScopeType: "PAROISSE" },
    { role: "CHEF", resource: "PERSONNE", action: "READ", maxScopeType: "SECTION" },
    { role: "SUPER_ADMIN", resource: "APPARTENANCE", action: "CREATE", maxScopeType: "DIOCESE" },
    { role: "ADMIN_DOYENNE", resource: "APPARTENANCE", action: "CREATE", maxScopeType: "DOYENNE" },
    { role: "ADMIN_PAROISSE", resource: "APPARTENANCE", action: "CREATE", maxScopeType: "PAROISSE" },
    { role: "SUPER_ADMIN", resource: "UTILISATEUR", action: "CREATE", maxScopeType: "DIOCESE", condition: { targetRoleCode: "MILITANT" } },
    { role: "ADMIN_DOYENNE", resource: "UTILISATEUR", action: "CREATE", maxScopeType: "DOYENNE", condition: { targetRoleCode: "MILITANT" } },
    { role: "SUPER_ADMIN", resource: "MANDAT", action: "CREATE", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "MANDAT", action: "REVOKE", maxScopeType: "DIOCESE" },
    { role: "ADMIN_DOYENNE", resource: "MANDAT", action: "CREATE", maxScopeType: "DOYENNE" },
    { role: "ADMIN_DOYENNE", resource: "MANDAT", action: "REVOKE", maxScopeType: "DOYENNE" },
    { role: "ADMIN_PAROISSE", resource: "MANDAT", action: "CREATE", maxScopeType: "PAROISSE" },
    { role: "ADMIN_PAROISSE", resource: "MANDAT", action: "REVOKE", maxScopeType: "PAROISSE" },
    { role: "SUPER_ADMIN", resource: "ORGANISATION", action: "READ", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "ORGANISATION", action: "CREATE", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "ORGANISATION", action: "UPDATE", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "UTILISATEUR", action: "READ", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "AUDIT", action: "READ", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "ACTIVITE", action: "CREATE", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "ACTIVITE", action: "READ", maxScopeType: "DIOCESE" },
    { role: "ADMIN_DOYENNE", resource: "ACTIVITE", action: "CREATE", maxScopeType: "DOYENNE" },
    { role: "ADMIN_DOYENNE", resource: "ACTIVITE", action: "READ", maxScopeType: "DOYENNE" },
    { role: "ADMIN_PAROISSE", resource: "ACTIVITE", action: "CREATE", maxScopeType: "PAROISSE" },
    { role: "ADMIN_PAROISSE", resource: "ACTIVITE", action: "READ", maxScopeType: "PAROISSE" },
    { role: "CHEF", resource: "ACTIVITE", action: "CREATE", maxScopeType: "SECTION" },
    { role: "CHEF", resource: "ACTIVITE", action: "READ", maxScopeType: "SECTION" },
    { role: "ADMIN_DOYENNE", resource: "ORGANISATION", action: "READ", maxScopeType: "DOYENNE" },
    { role: "ADMIN_DOYENNE", resource: "UTILISATEUR", action: "READ", maxScopeType: "DOYENNE" },
    { role: "ADMIN_PAROISSE", resource: "ORGANISATION", action: "READ", maxScopeType: "PAROISSE" },
    { role: "ADMIN_PAROISSE", resource: "UTILISATEUR", action: "READ", maxScopeType: "PAROISSE" },
    { role: "ADMIN_PAROISSE", resource: "UTILISATEUR", action: "CREATE", maxScopeType: "PAROISSE", condition: { targetRoleCode: "MILITANT" } },
    { role: "ADMIN_PAROISSE", resource: "UTILISATEUR", action: "SUSPEND", maxScopeType: "PAROISSE" },
    { role: "ADMIN_PAROISSE", resource: "DEMANDE", action: "READ", maxScopeType: "PAROISSE" },
    { role: "ADMIN_PAROISSE", resource: "DEMANDE", action: "VALIDATE", maxScopeType: "PAROISSE" },
    { role: "ADMIN_PAROISSE", resource: "DEMANDE", action: "REJECT", maxScopeType: "PAROISSE" },
    { role: "ADMIN_DOYENNE", resource: "DEMANDE", action: "READ", maxScopeType: "DOYENNE" },
    { role: "ADMIN_DOYENNE", resource: "DEMANDE", action: "VALIDATE", maxScopeType: "DOYENNE" },
    { role: "ADMIN_DOYENNE", resource: "DEMANDE", action: "REJECT", maxScopeType: "DOYENNE" },
    { role: "SUPER_ADMIN", resource: "DEMANDE", action: "READ", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "DEMANDE", action: "VALIDATE", maxScopeType: "DIOCESE" },
    { role: "SUPER_ADMIN", resource: "DEMANDE", action: "REJECT", maxScopeType: "DIOCESE" },
    { role: "CHEF", resource: "DEMANDE", action: "CREATE", maxScopeType: "SECTION" },
    { role: "CHEF", resource: "DEMANDE", action: "READ", maxScopeType: "SECTION" },
    { role: "ADMIN_PAROISSE", resource: "DEMANDE", action: "CREATE", maxScopeType: "PAROISSE" },
    { role: "ADMIN_DOYENNE", resource: "DEMANDE", action: "CREATE", maxScopeType: "DOYENNE" },
    { role: "MILITANT", resource: "DEMANDE", action: "READ", maxScopeType: "SELF" },
    { role: "MILITANT", resource: "ATTESTATION", action: "READ", maxScopeType: "SELF" },
    { role: "CHEF", resource: "PRESENCE", action: "CREATE", maxScopeType: "SECTION" },
    { role: "CHEF_TERRAIN", resource: "ACTIVITE", action: "READ", maxScopeType: "SECTION" },
    { role: "CHEF_TERRAIN", resource: "PRESENCE", action: "CREATE", maxScopeType: "SECTION" },
    { role: "CHEF", resource: "UTILISATEUR", action: "READ", maxScopeType: "SECTION" },
    { role: "MILITANT", resource: "UTILISATEUR", action: "READ", maxScopeType: "SELF" },
    // Chaque compte modifie ses propres accès ; pas une session de secours (CHEF_TERRAIN).
    ...roles.filter(([role]) => role !== "CHEF_TERRAIN").map(([role]) => ({ role, resource: "UTILISATEUR", action: "UPDATE", maxScopeType: "SELF" as const, condition: { selfOnly: true } })),
    { role: "MILITANT", resource: "COTISATION", action: "READ", maxScopeType: "SELF" },
    { fonction: "TRESORIER", resource: "COTISATION", action: "CREATE", maxScopeType: "PAROISSE" },
    { fonction: "TRESORIER", resource: "COTISATION", action: "READ", maxScopeType: "PAROISSE" },
    { fonction: "REFERENT_SECURITE", resource: "FICHE_SANITAIRE", action: "READ", maxScopeType: "SECTION" }, // scope réel = ACTIVITY, résolu via Mandat
  ];

  for (const p of basePermissions) {
    const roleRef = p.role ? await roleId(p.role) : null;
    const fonctionRef = p.fonction ? await fonctionId(p.fonction) : null;
    const resourceRef = await resourceId(p.resource);
    const actionRef = await actionId(p.action);
    const data = {
      roleId: roleRef,
      fonctionId: fonctionRef,
      resourceId: resourceRef,
      actionId: actionRef,
      maxScopeType: p.maxScopeType,
      condition: p.condition,
    } as const;
    const existing = await prisma.permission.findFirst({
      where: {
        roleId: roleRef,
        fonctionId: fonctionRef,
        resourceId: resourceRef,
        actionId: actionRef,
        maxScopeType: p.maxScopeType,
        condition: p.condition === undefined ? { equals: Prisma.DbNull } : { equals: p.condition },
      },
    });
    if (existing) await prisma.permission.update({ where: { id: existing.id }, data });
    else await prisma.permission.create({ data });
  }

  // A chef may propose an affiliation but cannot validate/create one directly.
  await prisma.permission.deleteMany({
    where: {
      role: { code: "CHEF" },
      resource: { code: "APPARTENANCE" },
      action: { code: "CREATE" },
    },
  });

  // Matrice V1 : l'audit global est réservé au diocèse. Supprimer les anciens
  // droits du seed précédent, car un upsert seul ne révoque pas une permission.
  await prisma.permission.deleteMany({
    where: {
      role: { code: "ADMIN_DOYENNE" },
      resource: { code: "AUDIT" },
      action: { code: "READ" },
    },
  });

  // Supprime l'ancien CREATE générique, qui permettrait de contourner la
  // restriction targetRoleCode= MILITANT portée par la permission actuelle.
  await prisma.permission.deleteMany({
    where: {
      role: { code: "ADMIN_PAROISSE" },
      resource: { code: "UTILISATEUR" },
      action: { code: "CREATE" },
      condition: { equals: Prisma.DbNull },
    },
  });

  console.log(`RBAC : ${roles.length} rôles, ${fonctions.length} fonctions, ${basePermissions.length} permissions de base.`);
  console.log("Seed terminé.");
}

function slug(s: string): string {
  return s
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
