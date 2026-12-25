"use client";

import { usePathname } from "next/navigation";
import { Bone, PanelSkeleton } from "@/components/Skeleton";
import { AdminFrame } from "@/components/dashboard/AdminFrame";
import { getLastAdminFrame } from "@/components/dashboard/last-frame";

/** Attente du panel : l'en-tête et le menu restent, seule la zone de travail se dessine. */
export function AdminLoading() {
  const content = <PanelSkeleton pathname={usePathname()} />;
  const frame = getLastAdminFrame();
  if (frame) return <AdminFrame frame={frame}>{content}</AdminFrame>;
  // Première page ouverte : le rôle n'est pas encore connu, donc le menu non plus.
  return (
    <div className="portail min-h-screen">
      <div className="border-b border-marine-900/10"><div aria-hidden="true" className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6"><div className="flex flex-1 items-center gap-3 lg:w-[16rem] lg:flex-none"><Bone className="h-11 w-11 shrink-0" /><div><Bone className="h-4 w-28" /><Bone className="mt-2 h-3 w-36" /></div></div><Bone className="order-last h-12 w-full lg:order-none lg:max-w-xl lg:flex-1" /></div></div>
      <div className="mx-auto max-w-[1440px] lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8 lg:px-6">
        <div aria-hidden="true" className="my-5 hidden h-[34rem] rounded-[28px_28px_28px_8px] bg-marine-900 shadow-pose lg:block" />
        <main className="min-w-0 px-4 pb-16 pt-6 sm:px-6 lg:px-0 lg:pt-8">{content}</main>
      </div>
    </div>
  );
}
