/** Moins de 18 ans aujourd'hui ; une date absente ou invalide donne false. Partagé par les formulaires et le serveur. */
export function isUnder18(birthDate: Date, now = new Date()) {
  let age = now.getFullYear() - birthDate.getFullYear();
  const month = now.getMonth() - birthDate.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < birthDate.getDate())) age -= 1;
  return age < 18;
}
