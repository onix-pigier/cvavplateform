/** Initiales, tant qu'aucune photo approuvée n'existe. */
export function PersonAvatar({ firstName, lastName, size = "sm" }: { firstName: string; lastName: string; size?: "sm" | "lg" }) {
  const initials = `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toLocaleUpperCase("fr-FR");
  const dimensions = size === "lg" ? "h-16 w-16 rounded-[20px_20px_20px_6px] text-[22px] sm:h-20 sm:w-20 sm:text-[26px]" : "h-11 w-11 rounded-[14px_14px_14px_4px] text-[15px]";
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center bg-marine-900 font-extrabold text-sable-50 ${dimensions}`}>{initials || "?"}</span>;
}
