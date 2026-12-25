"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { forgetAdminFrame } from "@/components/dashboard/last-frame";

/**
 * Fine barre en haut de l'écran pendant qu'une page interne se prépare. L'ancienne page
 * reste affichée jusqu'à l'arrivée de la nouvelle ou de son écran d'attente.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const place = `${pathname}?${useSearchParams()}`;
  const [leaving, setLeaving] = useState(false);

  useEffect(() => setLeaving(false), [place]);
  useEffect(() => { if (pathname === "/login") forgetAdminFrame(); }, [pathname]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target || link.hasAttribute("download") || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname + url.search === location.pathname + location.search) return;
      setLeaving(true);
      // Une page qui renvoie à celle-ci ne change pas l'adresse : la barre s'efface seule.
      clearTimeout(timer);
      timer = setTimeout(() => setLeaving(false), 15_000);
    };
    document.addEventListener("click", onClick);
    return () => { document.removeEventListener("click", onClick); clearTimeout(timer); };
  }, []);

  if (!leaving) return null;
  return <div role="progressbar" aria-label="Ouverture de la page" className="barre-navigation fixed inset-x-0 top-0 z-[70] h-1 origin-left bg-foulard-500" />;
}
