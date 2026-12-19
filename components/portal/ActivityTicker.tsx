import { ScarfPoint } from "./PortalIcons";

/**
 * Bande bleu « uniforme » qui fait défiler les types d'activités du référentiel.
 * La liste est doublée pour boucler sans saut ; la copie est cachée aux
 * lecteurs d'écran. Pause au survol ou au focus, statique en mouvement réduit.
 */
export function ActivityTicker({ types }: { types: string[] }) {
  if (types.length === 0) return null;

  const items = (hidden: boolean) => (
    <ul className="defile-liste" aria-hidden={hidden || undefined}>
      {types.map((type) => (
        <li key={type} className="flex items-center gap-6">
          <span>{type}</span>
          <ScarfPoint />
        </li>
      ))}
    </ul>
  );

  return (
    <section
      aria-label="Types d’activités du mouvement"
      tabIndex={0}
      className="defile overflow-hidden bg-ciel-300 px-4 py-4 sm:px-8 lg:px-12 text-[clamp(1.25rem,2.4vw,2rem)] font-extrabold tracking-[-0.02em] text-marine-950 focus-visible:outline-offset-[-3px]"
    >
      <div className="defile-piste">
        {items(false)}
        {items(true)}
      </div>
    </section>
  );
}
