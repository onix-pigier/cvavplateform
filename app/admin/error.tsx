"use client";

import { toolButtonClass } from "@/components/portal/form-styles";

export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main role="alert" className="portail flex min-h-screen flex-col justify-center px-5 py-12">
    <div className="mx-auto w-full max-w-xl">
      <h1 className="text-[30px] font-extrabold leading-[1.05] tracking-[-0.03em] text-marine-950">Cette page n’a pas pu être chargée</h1>
      <p className="mt-3 text-[15px] leading-6">Vos données n’ont pas été modifiées. Réessayez ; si le problème continue, prévenez l’administrateur du portail.</p>
      <button type="button" onClick={reset} className={`mt-6 ${toolButtonClass}`}>Réessayer</button>
    </div>
  </main>;
}
