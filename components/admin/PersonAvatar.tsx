/** Photo de la fiche si elle existe, sinon les initiales. `photo` vient de photoSource(). */
export function PersonAvatar({ firstName, lastName, photo, size = "sm" }: { firstName: string; lastName: string; photo?: string | null; size?: "sm" | "lg" }) {
  const initials = `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toLocaleUpperCase("fr-FR");
  const dimensions = size === "lg" ? "h-20 w-20 rounded-[24px_24px_24px_8px] text-[24px] sm:h-28 sm:w-28 sm:text-[32px]" : "h-11 w-11 rounded-[14px_14px_14px_4px] text-[15px]";
  // eslint-disable-next-line @next/next/no-img-element -- image privée, écrite dans la page : rien à optimiser
  if (photo) return <img src={photo} alt={size === "lg" ? `Photo de ${firstName} ${lastName}` : ""} className={`shrink-0 bg-sable-200 object-cover ${dimensions}`} />;
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center bg-marine-900 font-extrabold text-sable-50 ${dimensions}`}>{initials || "?"}</span>;
}
