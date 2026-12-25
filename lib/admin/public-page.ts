import "server-only";
import type { AdminContext } from "@/lib/admin/context";
import { prisma } from "@/lib/prisma";
import type { PublicPlaceType } from "@/modules/organisation/public-page";

export type EditablePlace = { scopeType: PublicPlaceType; scopeId: string; name: string; address: string | null; publicPath: string };

/** Lieu dont cette affectation peut écrire la page publique : le sien, ou un lieu qui en dépend. Null sinon. */
export async function getEditablePlace(context: AdminContext, scopeType?: string, scopeId?: string): Promise<EditablePlace | null> {
  if (!context.canEditPublicPage) return null;
  const { assignment } = context;
  const type = scopeType || assignment.scopeType;
  const id = scopeId || assignment.scopeId!;
  if (type === "PAROISSE") {
    if (!context.parishIds.includes(id)) return null;
    const parish = await prisma.paroisse.findUnique({ where: { id }, select: { name: true, address: true } });
    return parish && { scopeType: type, scopeId: id, ...parish, publicPath: `/paroisses/${id}` };
  }
  if (type === "DOYENNE") {
    const own = assignment.scopeType === "DOYENNE" && assignment.scopeId === id;
    const deanery = own || assignment.scopeType === "DIOCESE"
      ? await prisma.doyenne.findFirst({ where: { id, isActive: true, ...(own ? {} : { dioceseId: assignment.scopeId! }) }, select: { name: true } })
      : null;
    return deanery && { scopeType: type, scopeId: id, name: deanery.name, address: null, publicPath: `/doyennes/${id}` };
  }
  if (type === "DIOCESE" && assignment.scopeType === "DIOCESE" && assignment.scopeId === id) {
    const diocese = await prisma.diocese.findUnique({ where: { id }, select: { name: true } });
    return diocese && { scopeType: type, scopeId: id, name: diocese.name, address: null, publicPath: "/#responsables" };
  }
  return null;
}
