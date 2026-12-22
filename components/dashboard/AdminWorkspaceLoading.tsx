import Image from "next/image";

/** Garde le cadre du panel en place pendant la lecture des données. */
export function AdminWorkspaceLoading({ label }: { label: string }) {
  const bar = "rounded-full bg-marine-900/10";
  return (
    <div className="portail min-h-screen">
      <header className="border-b border-marine-900/10">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-white p-0.5 shadow-pose"><Image src="/assets/public/logo.png" alt="" width={80} height={80} className="h-full w-full object-contain" /></span>
          <span className="flex-1 text-[17px] font-bold text-marine-950 lg:w-[12.25rem] lg:flex-none">CV-AV Daloa</span>
          <div aria-hidden="true" className={`order-last h-12 w-full lg:order-none lg:max-w-xl lg:flex-1 ${bar}`} />
        </div>
      </header>
      <div className="mx-auto max-w-[1440px] lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8 lg:px-6">
        <div aria-hidden="true" className="my-5 hidden h-[30rem] rounded-[28px_28px_28px_8px] bg-marine-900 lg:block" />
        <main aria-label={`Chargement ${label}`} aria-busy="true" className="min-w-0 px-4 pb-16 pt-6 sm:px-6 lg:px-0 lg:pt-8">
          <div className="motion-safe:animate-pulse">
            <div className={`h-10 max-w-xs ${bar}`} />
            <div className={`mt-4 h-4 max-w-lg ${bar}`} />
            <div className="forme-a mt-8 grid gap-6 bg-white/70 p-6 shadow-pose sm:p-7">
              {Array.from({ length: 6 }, (_, index) => <div key={index}><div className={`h-4 max-w-[16rem] ${bar}`} /><div className={`mt-2 h-3 max-w-md ${bar}`} /></div>)}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
