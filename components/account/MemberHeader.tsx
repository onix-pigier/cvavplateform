import Image from "next/image";
import Link from "next/link";
import { logout } from "@/app/(auth)/logout/actions";
import { secondaryButtonClass } from "@/components/portal/form-styles";

/** En-tête de l'espace personnel : militant et pages du compte. */
export function MemberHeader({ subtitle }: { subtitle: string }) {
  return (
    <header className="border-b border-marine-900/10 bg-sable-50">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/espace" className="flex min-h-11 min-w-0 items-center gap-3 rounded-2xl">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white p-0.5 shadow-pose"><Image src="/assets/public/logo.png" alt="" width={80} height={80} className="h-full w-full object-contain" /></span>
          <span className="min-w-0 leading-tight"><span className="block whitespace-nowrap text-[17px] font-bold text-marine-950">CV-AV Daloa</span><span className="block truncate text-[13px] text-marine-700">{subtitle}</span></span>
        </Link>
        <div className="flex shrink-0 items-center gap-1">
          <Link href="/" className="hidden min-h-11 items-center rounded-full px-4 text-[15px] font-semibold text-marine-900 hover:bg-sable-100 sm:inline-flex">Portail public</Link>
          <form action={logout}><button type="submit" className={secondaryButtonClass}>Se déconnecter</button></form>
        </div>
      </div>
    </header>
  );
}
