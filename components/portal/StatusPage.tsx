import type { ReactNode } from "react";
import Image from "next/image";

/** Page d'un seul message : introuvable, erreur, vérification. Sans lien ni donnée, elle s'affiche même quand le reste est en panne. */
export function StatusPage({ title, children, action, alert = false }: { title: string; children: ReactNode; action: ReactNode; alert?: boolean }) {
  return (
    <main className="portail flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <Image src="/assets/public/logo.png" alt="CV-AV Daloa" width={96} height={96} unoptimized className="h-20 w-20 rounded-full bg-white object-contain p-1 shadow-pose" />
      <div role={alert ? "alert" : undefined} className="forme-a mt-6 w-full max-w-xl bg-white/70 p-6 text-center shadow-pose sm:p-10">
        <h1 className="text-balance text-[clamp(2rem,4.4vw,3rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-marine-950">{title}</h1>
        <div className="mt-4 grid justify-items-center gap-4 text-[17px] leading-relaxed text-marine-800">{children}</div>
        <div className="mt-7 flex flex-wrap justify-center gap-2">{action}</div>
      </div>
    </main>
  );
}
