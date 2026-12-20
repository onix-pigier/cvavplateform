import "../(public)/portail.css";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

// Espace d'administration : session valide en base et rôle d'encadrement.
// Chaque page et chaque action revérifient ensuite le périmètre avec authorize().
const ADMIN_AREA_ROLES = new Set([
  "SUPER_ADMIN",
  "ADMIN_DOYENNE",
  "ADMIN_PAROISSE",
  "CHEF",
  "CHEF_TERRAIN",
  "AUMONIER_DIOCESE",
  "AUMONIER_DOYENNE",
  "AUMONIER_PAROISSE",
]);

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.roles.some((role) => ADMIN_AREA_ROLES.has(role.roleCode))) redirect("/militant/dashboard");
  return <>
    {/* Sans JavaScript, React ne remplace pas l'écran d'attente : le contenu, déjà envoyé, est montré en CSS. */}
    <noscript><style>{'template[id^="B:"]+*{display:none!important}div[hidden][id^="S:"]{display:block!important}'}</style></noscript>
    {children}
  </>;
}
