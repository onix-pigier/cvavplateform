import type { ReactNode } from "react";

/** Un bloc d'attente, à la taille et à la forme de ce qu'il remplace. */
export function Bone({ className }: { className: string }) {
  return <div className={`attente-bloc ${/rounded|forme-|cadre-/.test(className) ? "" : "rounded-full"} ${className}`} />;
}

/** Écran d’attente : une phrase pour les lecteurs d’écran, des blocs muets pour les autres. */
export function Waiting({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className="attente"><p className="sr-only">Chargement…</p><div aria-hidden="true" className={className}>{children}</div></div>;
}

const card = "min-w-0 overflow-hidden bg-white/70 shadow-pose";

function Title({ action = true }: { action?: boolean }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between lg:mb-8">
      <div className="min-w-0 flex-1"><Bone className="h-9 max-w-xs sm:h-11" /><Bone className="mt-3 h-4 max-w-md" /></div>
      {action && <Bone className="h-11 w-44" />}
    </div>
  );
}

function Rows({ count = 6, round = true }: { count?: number; round?: boolean }) {
  return (
    <div className={`forme-a divide-y divide-marine-900/10 ${card}`}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex min-h-[4.5rem] items-center gap-4 px-5 py-3 sm:px-7">
          {round && <Bone className="h-11 w-11 shrink-0" />}
          <div className="min-w-0 flex-1"><Bone className={`h-4 ${["max-w-[14rem]", "max-w-[10rem]", "max-w-[12rem]"][index % 3]}`} /><Bone className="mt-2 h-3 max-w-[18rem]" /></div>
          <Bone className="hidden h-6 w-20 sm:block" />
        </div>
      ))}
    </div>
  );
}

function Figures() {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">{["a", "b", "c", "d"].map((shape) => <div key={shape} className={`forme-${shape} p-5 ${card}`}><Bone className="h-9 w-16" /><Bone className="mt-3 h-3.5 max-w-[7rem]" /></div>)}</div>;
}

const bars = ["h-1/3", "h-1/2", "h-2/5", "h-3/5", "h-1/2", "h-3/4", "h-2/3", "h-4/5"];
function Chart({ shape }: { shape: string }) {
  return (
    <div className={`forme-${shape} p-5 sm:p-7 ${card}`}>
      <Bone className="h-5 max-w-[12rem]" />
      <div className="mt-6 flex h-40 items-end gap-2 border-b-2 border-marine-900/10">{bars.map((height, index) => <Bone key={index} className={`flex-1 rounded-t-xl ${height}`} />)}</div>
    </div>
  );
}

const Filters = () => <div className="mb-6 flex flex-wrap gap-3"><Bone className="h-12 min-w-[12rem] flex-1 rounded-2xl" /><Bone className="h-12 w-40 rounded-2xl" /><Bone className="hidden h-12 w-40 rounded-2xl sm:block" /></div>;

/** Zone de travail du panel : la silhouette suit la page demandée. */
export function PanelSkeleton({ pathname }: { pathname: string }) {
  if (pathname === "/admin/dashboard") return <Waiting className="grid gap-6"><Title action={false} /><Figures /><Rows count={4} round={false} /></Waiting>;
  if (pathname === "/admin/statistiques") return <Waiting><Title /><Filters /><div className="grid gap-6"><Figures /><div className="grid gap-6 lg:grid-cols-2"><Chart shape="a" /><Chart shape="b" /></div></div></Waiting>;
  const people = pathname.startsWith("/admin/personnes");
  // « /admin/personnes » est une liste ; un segment de plus, une fiche.
  if (pathname.split("/").length > 3) return <Waiting><Title /><div className="grid gap-6 lg:grid-cols-2"><FormCard shape="a" /><FormCard shape="b" /></div><div className="mt-6"><Rows count={3} round={people} /></div></Waiting>;
  return <Waiting><Title /><Filters /><Rows round={people} /></Waiting>;
}

function FormCard({ shape = "a", photo = false }: { shape?: string; photo?: boolean }) {
  return (
    <div className={`forme-${shape} grid gap-5 p-5 sm:p-7 ${card}`}>
      <Bone className="h-5 max-w-[12rem]" />
      {photo && <Bone className="h-32 w-32 rounded-[28px_28px_28px_8px]" />}
      {[0, 1, 2].map((item) => <div key={item}><Bone className="h-3.5 max-w-[8rem]" /><Bone className="mt-2 h-12 rounded-2xl" /></div>)}
    </div>
  );
}

const logoBar = <div className="flex items-center gap-3"><Bone className="h-11 w-11 shrink-0" /><div><Bone className="h-4 w-28" /><Bone className="mt-2 h-3 w-36" /></div></div>;

/** Pages du compte : même en-tête, mêmes onglets, même colonne. */
export function AccountSkeleton() {
  return (
    <div className="portail min-h-screen">
      <Waiting>
        <div className="border-b border-marine-900/10"><div className="mx-auto flex max-w-[1200px] items-center justify-between px-4 py-3 sm:px-6">{logoBar}<Bone className="hidden h-11 w-36 sm:block" /></div></div>
        <div className="mx-auto max-w-[1200px] px-4 pb-16 pt-6 sm:px-6 lg:pt-8">
          <Title action={false} />
          <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8"><div className="h-40 rounded-[28px_28px_28px_8px] bg-marine-900 shadow-pose" /><FormCard photo /></div>
        </div>
      </Waiting>
    </div>
  );
}

/** Accueil d'un militant. */
export function MemberSkeleton() {
  return (
    <div className="portail min-h-screen">
      <Waiting>
        <div className="border-b border-marine-900/10"><div className="mx-auto flex max-w-[1200px] items-center justify-between px-4 py-3 sm:px-6">{logoBar}<Bone className="hidden h-11 w-36 sm:block" /></div></div>
        <div className="mx-auto grid max-w-[1200px] gap-6 px-4 pb-16 pt-6 sm:px-6 lg:pt-8">
          <div className="forme-a flex items-center gap-5 bg-marine-900 p-6 [--attente-teinte:rgb(245_234_219/0.16)] sm:p-8"><Bone className="h-20 w-20 shrink-0" /><div className="flex-1"><Bone className="h-9 max-w-xs" /><Bone className="mt-3 h-4 max-w-sm" /></div></div>
          <Figures /><Rows count={3} round={false} />
        </div>
      </Waiting>
    </div>
  );
}

const portalWidth = "mx-auto w-full max-w-[1440px] px-4 pt-4 sm:px-8 lg:px-12 lg:pt-8";

/** Annuaire : la mosaïque des doyennés. */
export function DirectorySkeleton() {
  return (
    <Waiting className={portalWidth}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        <Bone className="forme-a h-72 sm:col-span-2 lg:row-span-2 lg:h-auto lg:min-h-[34rem]" />
        {["b", "c", "d", "a"].map((shape) => <Bone key={shape} className={`forme-${shape} h-52 lg:h-64`} />)}
      </div>
    </Waiting>
  );
}

/** Fiche d'une paroisse ou d'un doyenné : texte à gauche, photo à droite. */
export function PlaceSkeleton() {
  return (
    <Waiting className={portalWidth}>
      <Bone className="h-4 max-w-[16rem]" />
      <div className="mt-8 grid gap-8 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-6"><Bone className="h-14 max-w-md rounded-2xl lg:h-20" /><Bone className="mt-3 h-14 max-w-xs rounded-2xl lg:h-20" /><Bone className="mt-6 h-5 max-w-sm" /><Bone className="mt-8 h-[52px] w-56" /></div>
        <Bone className="cadre-foulard aspect-[4/3] lg:col-span-6" />
      </div>
    </Waiting>
  );
}
