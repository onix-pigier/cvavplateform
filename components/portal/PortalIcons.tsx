/** Pictogrammes du portail public : trait de 2 px, bouts ronds, couleur héritée. */
type IconProps = { className?: string };

export function ArrowIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SearchIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function MenuIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Foulard plié du mouvement : triangle orange, bord roulé clair, liseré vert. */
export function ScarfMark({ className = "h-8 w-12" }: IconProps) {
  return (
    <svg viewBox="0 0 120 80" aria-hidden="true" className={className}>
      <path d="M4 6 Q60 0 116 6 L64 76 Q60 80 56 76 Z" className="fill-foulard-500" />
      <path d="M4 6 Q60 0 116 6 L110 14 Q60 8 10 14 Z" className="fill-sable-50" />
      <path d="M10 14 Q60 8 110 14 L107 18 Q60 12 13 18 Z" className="fill-feuille-600" />
    </svg>
  );
}

/** Pointe du foulard, utilisée comme séparateur. */
export function ScarfPoint({ className = "h-4 w-5" }: IconProps) {
  return (
    <svg viewBox="0 0 20 16" aria-hidden="true" className={className}>
      <path d="M1 1h18L10.8 14.6a1 1 0 0 1-1.6 0Z" className="fill-foulard-500" />
    </svg>
  );
}
