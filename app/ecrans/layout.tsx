import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

// Galerie des maquettes : réservée aux administrateurs (décision du 2026-12-18).
// Le middleware filtre déjà sur le jeton ; ici on revérifie les rôles en base.
const ADMIN_ROLES = ["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"];

export default async function EcransLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.roles.some((role) => ADMIN_ROLES.includes(role.roleCode))) redirect("/espace");
  return children;
}
