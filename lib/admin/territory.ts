import "server-only";
import { prisma } from "@/lib/prisma";
import { stripDeaneryPrefix } from "@/lib/portal/directory";

export async function getParishIdsForScope(scopeType: string, scopeId: string | null) {
  if (!scopeId) return [];
  if (scopeType === "DIOCESE") {
    return (await prisma.paroisse.findMany({ where: { isActive: true, doyenne: { dioceseId: scopeId, isActive: true } }, select: { id: true } })).map(({ id }) => id);
  }
  if (scopeType === "DOYENNE") {
    return (await prisma.paroisse.findMany({ where: { isActive: true, doyenneId: scopeId, doyenne: { isActive: true } }, select: { id: true } })).map(({ id }) => id);
  }
  if (scopeType === "PAROISSE") {
    return (await prisma.paroisse.findMany({ where: { isActive: true, id: scopeId, doyenne: { isActive: true } }, select: { id: true } })).map(({ id }) => id);
  }
  if (scopeType === "SECTION") {
    const section = await prisma.section.findFirst({ where: { id: scopeId, isActive: true, paroisse: { isActive: true, doyenne: { isActive: true } } }, select: { paroisseId: true } });
    return section ? [section.paroisseId] : [];
  }
  if (scopeType === "EQUIPE") {
    const team = await prisma.team.findFirst({ where: { id: scopeId, isActive: true, section: { isActive: true, paroisse: { isActive: true, doyenne: { isActive: true } } } }, select: { section: { select: { paroisseId: true } } } });
    return team ? [team.section.paroisseId] : [];
  }
  return [];
}

export function scopeLabel(scopeType: string) {
  const labels: Record<string, string> = { DIOCESE: "Diocèse", DOYENNE: "Doyenné", PAROISSE: "Paroisse", SECTION: "Section", EQUIPE: "Équipe", SELF: "Personnel" };
  return labels[scopeType] ?? "Lieu";
}

export async function getScopeBreadcrumb(scopeType: string, scopeId: string | null) {
  if (!scopeId) return [];
  if (scopeType === "DIOCESE") {
    const diocese = await prisma.diocese.findUnique({ where: { id: scopeId }, select: { name: true } });
    return diocese ? [diocese.name] : [];
  }
  if (scopeType === "DOYENNE") {
    const doyenne = await prisma.doyenne.findUnique({ where: { id: scopeId }, select: { name: true, diocese: { select: { name: true } } } });
    return doyenne ? [doyenne.diocese.name, doyenne.name] : [];
  }
  if (scopeType === "PAROISSE") {
    const parish = await prisma.paroisse.findUnique({ where: { id: scopeId }, select: { name: true, doyenne: { select: { name: true, diocese: { select: { name: true } } } } } });
    return parish ? [parish.doyenne.diocese.name, parish.doyenne.name, parish.name] : [];
  }
  if (scopeType === "SECTION") {
    const section = await prisma.section.findUnique({ where: { id: scopeId }, select: { name: true, paroisse: { select: { name: true, doyenne: { select: { name: true, diocese: { select: { name: true } } } } } } } });
    return section ? [section.paroisse.doyenne.diocese.name, section.paroisse.doyenne.name, section.paroisse.name, section.name] : [];
  }
  if (scopeType === "EQUIPE") {
    const team = await prisma.team.findUnique({ where: { id: scopeId }, select: { name: true, section: { select: { name: true, paroisse: { select: { name: true, doyenne: { select: { name: true, diocese: { select: { name: true } } } } } } } } } });
    return team ? [team.section.paroisse.doyenne.diocese.name, team.section.paroisse.doyenne.name, team.section.paroisse.name, team.section.name, team.name] : [];
  }
  return [];
}

/** Nom du lieu à afficher : « Diocèse de Daloa », « Doyenné Louis Blé », « Paroisse Saint-Bernard ». */
export async function getScopeName(scopeType: string, scopeId: string | null) {
  const name = (await getScopeBreadcrumb(scopeType, scopeId)).at(-1);
  if (!name) return scopeLabel(scopeType);
  if (scopeType === "DOYENNE") return `Doyenné ${stripDeaneryPrefix(name)}`;
  return scopeType === "PAROISSE" && !name.startsWith("Paroisse ") ? `Paroisse ${name}` : name;
}

/** Doyennés visibles dans un périmètre. Le diocèse voit aussi ceux qui n'ont pas encore de paroisse. */
export function scopedDeaneryWhere(scope: { assignment: { scopeType: string; scopeId: string | null }; parishIds: string[] }) {
  const { scopeType, scopeId } = scope.assignment;
  return scopeType === "DIOCESE" && scopeId
    ? { isActive: true, dioceseId: scopeId }
    : { isActive: true, paroisses: { some: { id: { in: scope.parishIds } } } };
}
