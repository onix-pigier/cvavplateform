"use client";

import Image from "next/image";
// Portraits des doyennés : 4 fichiers de 13 à 25 Ko, servis tels quels et chargés
// d'emblée. En chargement différé, Chrome laissait leurs requêtes en suspens
// sous la ligne de flottaison (test « requêtes jamais terminées » instable).
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { DataConfidence } from "@/lib/generated/prisma/enums";
import { matchesDirectoryQuery, plural, stripDeaneryPrefix, type PublicDeanerySummary, type PublicDirectorySummary } from "@/lib/portal/directory";
import { CONFIRMATION_YEAR, confidenceDotClass, confidenceLabels } from "./ConfidenceBadge";
import { ArrowIcon, Notch, ScarfMark, SearchIcon } from "./PortalIcons";

type Kind = "eglise" | "portrait" | "aplat";
type Slot = { kind: Kind; rows: 1 | 2; span: string };

/**
 * Gabarit de la grille (12 colonnes en desktop, 2 en mobile), placé dans
 * l'ordre du DOM, sans `grid-flow-dense` : l'ordre de lecture et de focus
 * suit l'ordre visuel. En mobile, les cases d'une colonne vont par paires.
 * Chaque case préfère un type de couverture. Le remplissage « sans vide »
 * (5 rangées en desktop, avec la tuile titre et la légende) suppose la
 * répartition actuelle : 4 portraits, 3 églises, 2 aplats pour 9 doyennés.
 * Avec une autre répartition, les doyennés restent tous affichés mais la
 * grille peut laisser un trou. Une rangée s'allonge plutôt que de couper le texte.
 */
const slots: Slot[] = [
  { kind: "eglise", rows: 2, span: "col-span-2 lg:col-span-5 lg:row-span-2" },
  { kind: "portrait", rows: 2, span: "col-span-1 lg:col-span-3 lg:row-span-2" },
  { kind: "portrait", rows: 2, span: "col-span-1 lg:col-span-3 lg:row-span-2" },
  { kind: "eglise", rows: 1, span: "col-span-2 lg:col-span-5" },
  { kind: "aplat", rows: 2, span: "col-span-2 lg:col-span-4 lg:row-span-2" },
  { kind: "eglise", rows: 1, span: "col-span-2 lg:col-span-5" },
  { kind: "portrait", rows: 1, span: "col-span-1 lg:col-span-3" },
  { kind: "portrait", rows: 1, span: "col-span-1 lg:col-span-3" },
  { kind: "aplat", rows: 1, span: "col-span-2 lg:col-span-3" },
];
const shapes = ["forme-b", "forme-c", "forme-a", "forme-d"];
const portraitGrounds = ["bg-sable-200", "bg-caramel-400", "bg-ciel-200", "bg-sable-100"];
const churchGrounds = ["bg-ciel-300", "bg-ciel-100"];

function kindOf(doyenne: PublicDeanerySummary): Kind {
  return doyenne.cover?.kind ?? "aplat";
}

/** Place chaque doyenné dans la case qui convient à sa couverture. */
function planTiles(doyennes: PublicDeanerySummary[]) {
  const rest = [...doyennes];
  const plan: { doyenne: PublicDeanerySummary; slot: Slot; index: number }[] = [];
  for (let index = 0; rest.length > 0; index += 1) {
    const slot = slots[index % slots.length]!;
    const candidates = rest.map((doyenne, position) => ({ doyenne, position })).filter(({ doyenne }) => kindOf(doyenne) === slot.kind);
    // Les grandes cases reçoivent le doyenné qui a le plus de paroisses.
    const chosen = slot.rows === 2 ? candidates.sort((a, b) => b.doyenne.parishCount - a.doyenne.parishCount)[0] : candidates[0];
    const [doyenne] = rest.splice(chosen?.position ?? 0, 1);
    plan.push({ doyenne: doyenne!, slot, index });
  }
  return plan;
}

/** Ligne de vérification : la part confirmée, sinon le niveau dominant. */
function verification(doyenne: PublicDeanerySummary): { label: string; level: DataConfidence } | null {
  const counts = doyenne.confidenceCounts;
  if (doyenne.parishCount === 0) return null;
  if (counts.CONFIRMED_CURRENT > 0) {
    const n = counts.CONFIRMED_CURRENT;
    return { label: `${n} sur ${doyenne.parishCount} confirmée${n > 1 ? "s" : ""} en ${CONFIRMATION_YEAR}`, level: "CONFIRMED_CURRENT" };
  }
  const levels: DataConfidence[] = ["OFFICIAL_HISTORICAL", "HISTORICAL_TO_VERIFY", "TO_DOCUMENT"];
  const level = levels.reduce((best, current) => (counts[current] > counts[best] ? current : best));
  return { label: confidenceLabels[level], level };
}

function Heading({ level, className, children }: { level: 1 | 2 | 3; className: string; children: ReactNode }) {
  const Tag = `h${level}` as const;
  return <Tag className={className}>{children}</Tag>;
}

function DeaneryName({ name }: { name: string }) {
  const short = stripDeaneryPrefix(name);
  if (short === name) return <>{name}</>;
  return <><span className="font-medium">Doyenné</span> {short}</>;
}

function TileText({ doyenne, level, light = false, clamp = false }: { doyenne: PublicDeanerySummary; level: 2 | 3; light?: boolean; clamp?: boolean }) {
  const status = verification(doyenne);
  const muted = light ? "text-ciel-200" : "text-marine-800";
  return (
    <div className="min-w-0">
      <Heading level={level} className="text-[17px] font-extrabold leading-tight sm:text-[20px]"><DeaneryName name={doyenne.name} /></Heading>
      <p className={`mt-1 text-[14px] tabular-nums ${muted} ${clamp ? "line-clamp-3" : ""}`}>
        {plural(doyenne.parishCount, "paroisse")}{doyenne.villes.length > 0 && ` · ${doyenne.villes.join(", ")}`}
      </p>
      {status && (
        <p className="mt-1 flex items-start gap-2 text-[14px] font-semibold">
          <span className={`mt-[0.4rem] h-2 w-2 shrink-0 rounded-full ${light ? "bg-ciel-300" : confidenceDotClass[status.level]}`} aria-hidden="true" />
          {status.label}
        </p>
      )}
    </div>
  );
}

export function DeaneryBento({
  summary,
  headingLevel = 2,
  title = "Le diocèse, paroisse par paroisse.",
  initialQuery = "",
  showDirectoryLink = false,
}: {
  summary: PublicDirectorySummary;
  headingLevel?: 1 | 2;
  title?: string;
  initialQuery?: string;
  showDirectoryLink?: boolean;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [armed, setArmed] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  const gridRef = useRef<HTMLDivElement>(null);
  const tileLevel = (headingLevel + 1) as 2 | 3;
  const plan = useMemo(() => planTiles(summary.doyennes), [summary.doyennes]);

  const matches = useMemo(() => {
    const result = new Map<string, boolean>();
    for (const doyenne of summary.doyennes) {
      result.set(doyenne.id, matchesDirectoryQuery(query, { parish: "", ville: doyenne.villes.join(" "), doyenne: doyenne.name }));
    }
    return result;
  }, [query, summary.doyennes]);
  const matchCount = [...matches.values()].filter(Boolean).length;
  const filtering = query.trim().length > 0;
  // Si aucun doyenné ne correspond (nom de paroisse, par exemple), on n'estompe rien :
  // la recherche complète se fait dans la liste des paroisses.
  const dimming = filtering && matchCount > 0;

  // Apparition en cascade des tuiles situées sous la ligne de flottaison.
  // Les tuiles déjà visibles à l'hydratation ne sont jamais cachées (pas de
  // clignotement). Rien ne bouge en mouvement réduit.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || !("IntersectionObserver" in window)) return;
    if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const tiles = [...grid.querySelectorAll<HTMLElement>("[data-tile]")];
    const below = tiles.filter((tile) => tile.getBoundingClientRect().top >= window.innerHeight);
    if (below.length === 0) return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting);
      if (visible.length === 0) return;
      visible.forEach((entry) => observer.unobserve(entry.target));
      setSeen((previous) => new Set([...previous, ...visible.map((entry) => (entry.target as HTMLElement).dataset.tile!)]));
    }, { rootMargin: "0px 0px -8% 0px" });
    below.forEach((tile) => observer.observe(tile));
    setSeen(new Set(tiles.filter((tile) => !below.includes(tile)).map((tile) => tile.dataset.tile!)));
    setArmed(true);
    return () => observer.disconnect();
  }, []);

  const motion = (id: string, index: number) => {
    if (!armed) return { className: "", style: undefined };
    return {
      className: seen.has(id) ? "tuile-revelee" : "tuile-attente",
      style: { "--delai": `${(index % 4) * 70}ms` } as CSSProperties,
    };
  };

  const statusText = !filtering
    ? `${plural(summary.totals.doyennes, "doyenné")} · ${plural(summary.totals.paroisses, "paroisse")}`
    : matchCount > 0
      ? `${plural(matchCount, "doyenné")} pour « ${query.trim()} »`
      : initialQuery.trim() && query.trim() === initialQuery.trim()
        ? `Aucun doyenné ne porte ce nom. Les paroisses trouvées pour « ${query.trim()} » sont listées plus bas.`
        : `Aucun doyenné ne porte ce nom. Lancez la recherche pour chercher « ${query.trim()} » parmi les paroisses.`;

  const legend = (Object.keys(confidenceLabels) as DataConfidence[]).filter((level) => summary.totals.confidenceCounts[level] > 0);
  const titleMotion = motion("titre", 0);
  const legendMotion = motion("legende", plan.length + 1);

  return (
    <div ref={gridRef} className="grid grid-cols-2 gap-3 lg:auto-rows-[minmax(12.5rem,auto)] lg:grid-cols-12 lg:gap-4">
      <div data-tile="titre" style={titleMotion.style} className={`tuile forme-a ${titleMotion.className} col-span-2 justify-between gap-8 bg-marine-900 p-6 text-sable-50 sm:p-8 lg:col-span-4 lg:row-span-2`}>
        <div>
          <Heading level={headingLevel} className="text-balance text-[clamp(2rem,3.3vw,3rem)] font-extrabold leading-none tracking-[-0.035em]">{title}</Heading>
          <p className="mt-4 max-w-sm text-[16px] leading-relaxed text-ciel-200">Choisissez un doyenné, ou cherchez une paroisse par son nom ou sa ville.</p>
        </div>
        <form action="/paroisses#liste" method="get" role="search">
          <label htmlFor={`recherche-${headingLevel}`} className="sr-only">Nom de paroisse, ville ou doyenné</label>
          <div className="flex items-center gap-2 rounded-[20px] bg-sable-50 p-1.5">
            <input
              id={`recherche-${headingLevel}`}
              name="q"
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nom, ville ou doyenné"
              className="min-h-11 min-w-0 flex-1 bg-transparent px-3 text-base text-marine-950 placeholder:text-marine-700 focus:outline-none"
            />
            <button type="submit" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-foulard-500 text-marine-950 transition-colors hover:bg-caramel-300" aria-label="Rechercher dans l’annuaire"><SearchIcon /></button>
          </div>
          <p className="mt-3 text-[15px] tabular-nums text-ciel-200" aria-live="polite">{statusText}</p>
          {showDirectoryLink && (
            <Link href="/paroisses" className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-sable-50 underline decoration-foulard-500 decoration-2 underline-offset-[6px] hover:decoration-sable-50">
              Tout l’annuaire <ArrowIcon className="h-4 w-4" />
            </Link>
          )}
        </form>
      </div>

      {plan.map(({ doyenne, slot, index }) => {
        const kind = kindOf(doyenne);
        const shape = shapes[index % shapes.length];
        const href = `/doyennes/${encodeURIComponent(doyenne.id)}` as const;
        const tileMotion = motion(doyenne.id, index + 1);
        const dim = dimming && !matches.get(doyenne.id) ? "est-estompee" : "";
        const base = `tuile ${shape} ${slot.span} ${tileMotion.className} ${dim}`;
        const common = { href, "data-tile": doyenne.id, style: tileMotion.style };
        const cover = doyenne.cover;

        if (kind === "eglise" && cover && slot.rows === 2) {
          return (
            <Link key={doyenne.id} {...common} className={`${base} min-h-[24rem] bg-sable-200 lg:min-h-0`}>
              <Image src={cover.src} alt={cover.alt} fill sizes="(max-width: 1024px) 100vw, 42vw" className="tuile-photo -z-10 object-cover" />
              <div className="mx-3 mb-[70px] mt-auto rounded-[24px_24px_24px_8px] bg-sable-50 p-4 shadow-pose sm:max-w-[26rem] lg:mb-3 lg:mr-[84px]">
                <TileText doyenne={doyenne} level={tileLevel} />
              </div>
              <Notch />
            </Link>
          );
        }

        if (kind === "eglise" && cover) {
          return (
            <Link key={doyenne.id} {...common} className={`${base} grid min-h-[13rem] grid-cols-[1.1fr_1fr] lg:min-h-0 ${churchGrounds[index % churchGrounds.length]}`}>
              <div className="flex flex-col justify-end p-4 pb-5 sm:p-5">
                <TileText doyenne={doyenne} level={tileLevel} clamp />
              </div>
              <div className="relative m-2 overflow-hidden rounded-[26px_26px_26px_6px]">
                <Image src={cover.src} alt={cover.alt} fill sizes="(max-width: 1024px) 50vw, 20vw" className="tuile-photo object-cover" />
              </div>
              <Notch />
            </Link>
          );
        }

        if (kind === "portrait" && cover && slot.rows === 2) {
          return (
            <Link key={doyenne.id} {...common} className={`${base} min-h-[19rem] lg:min-h-0 ${portraitGrounds[index % portraitGrounds.length]}`}>
              <div className="relative mt-4 h-40 shrink-0 lg:h-[48%]">
                <Image src={cover.src} alt={cover.alt} fill unoptimized loading="eager" sizes="(max-width: 1024px) 50vw, 25vw" className="tuile-photo object-contain object-bottom mix-blend-multiply" />
              </div>
              <div className="mt-auto p-4 pb-[72px] sm:p-5 sm:pb-[76px] lg:pb-5 lg:pr-[84px]">
                <TileText doyenne={doyenne} level={tileLevel} clamp />
              </div>
              <Notch />
            </Link>
          );
        }

        if (kind === "portrait" && cover) {
          return (
            <Link key={doyenne.id} {...common} className={`${base} min-h-[15rem] lg:min-h-0 lg:flex-row ${portraitGrounds[index % portraitGrounds.length]}`}>
              <div className="relative ml-4 mt-4 h-24 w-24 shrink-0 lg:ml-2 lg:mt-3 lg:h-auto lg:w-[28%]">
                <Image src={cover.src} alt={cover.alt} fill unoptimized loading="eager" sizes="(max-width: 1024px) 96px, 10vw" className="tuile-photo object-contain object-left-bottom mix-blend-multiply lg:object-bottom" />
              </div>
              <div className="mt-auto p-4 pb-[70px] lg:pb-4 lg:pl-2 lg:pr-[80px]">
                <TileText doyenne={doyenne} level={tileLevel} clamp />
              </div>
              <Notch />
            </Link>
          );
        }

        if (slot.rows === 2) {
          return (
            <Link key={doyenne.id} {...common} className={`${base} min-h-[18rem] bg-sable-100 p-5 pb-20 sm:p-6 sm:pb-20 lg:min-h-0 lg:pb-6`}>
              <ScarfMark className="pointer-events-none absolute right-5 top-5 h-auto w-24 rotate-[10deg] sm:w-32" />
              <div className="max-w-[13rem] pr-2 sm:max-w-[16rem]"><TileText doyenne={doyenne} level={tileLevel} /></div>
              {doyenne.villes.length > 0 && (
                <ul className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-6 text-[clamp(1.25rem,2vw,1.75rem)] font-extrabold leading-tight tracking-[-0.02em] lg:pr-16" aria-label="Villes du doyenné">
                  {doyenne.villes.map((ville) => <li key={ville}>{ville}</li>)}
                </ul>
              )}
              <Notch />
            </Link>
          );
        }

        return (
          <Link key={doyenne.id} {...common} className={`${base} min-h-[11rem] bg-foulard-500 p-4 pb-[70px] text-marine-950 lg:min-h-0 lg:pb-4 lg:pr-4`}>
            <div className="lg:pr-12"><TileText doyenne={doyenne} level={tileLevel} clamp /></div>
            <Notch />
          </Link>
        );
      })}

      {legend.length > 0 && (
        <div data-tile="legende" style={legendMotion.style} className={`tuile forme-c ${legendMotion.className} col-span-2 justify-between gap-4 bg-white/60 p-5 ring-2 ring-inset ring-marine-900/10 lg:col-span-3`}>
          <Heading level={tileLevel} className="text-[17px] font-extrabold leading-tight">Ce que l’annuaire sait de chaque paroisse</Heading>
          <dl className="grid gap-1.5 text-[14px] tabular-nums">
            {legend.map((level) => (
              <div key={level} className="flex items-center gap-3">
                <dt className="order-2 flex items-center gap-3">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${confidenceDotClass[level]}`} aria-hidden="true" />
                  {confidenceLabels[level]}
                </dt>
                <dd className="order-1 w-7 text-right text-[19px] font-extrabold">{summary.totals.confidenceCounts[level]}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
