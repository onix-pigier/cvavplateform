import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import "./ecrans.css";

// Galerie des maquettes : réservée aux administrateurs (décision du 2026-12-18).
// proxy.ts ne voit que la présence du cookie : le contrôle des rôles se fait ici, en base.
const ADMIN_ROLES = ["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"];

export default async function EcransLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.roles.some((role) => ADMIN_ROLES.includes(role.roleCode))) redirect("/espace");
  return <div className="ecrans contents">{children}</div>;
}
