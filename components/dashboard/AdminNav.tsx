"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AdminIcon } from "@/components/admin/AdminIcons";
import type { AdminNavGroup } from "@/lib/admin/nav";

/** Menu du panel, posé sur fond marine (colonne de gauche et menu du téléphone). */
export function AdminNav({ groups }: { groups: AdminNavGroup[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigation d’administration" className="grid gap-5">
      {groups.map((group) => (
        <div key={group.title ?? "accueil"}>
          {group.title && <p className="mb-1 px-3 text-[13px] font-medium text-ciel-200">{group.title}</p>}
          <ul className="grid gap-0.5">
            {group.items.map((item) => {
              const active = pathname === item.path || pathname.startsWith(`${item.path}/`);
              return (
                <li key={item.path}>
                  <Link href={item.href} aria-current={active ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-2xl px-3 py-1.5 text-[15px] transition-colors ${active ? "bg-sable-50 font-bold text-marine-950" : "font-medium text-sable-50 hover:bg-marine-700"}`}>
                    <AdminIcon name={item.icon} />
                    <span className="min-w-0 flex-1 leading-tight">{item.label}</span>
                    {item.count ? <span className="grid h-6 min-w-6 place-items-center rounded-full bg-foulard-500 px-1.5 text-[13px] font-bold tabular-nums text-marine-950">{item.count}<span className="sr-only"> à traiter</span></span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
