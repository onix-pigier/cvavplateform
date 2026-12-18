export type DuplicateCandidate = {
  firstName: string;
  lastName: string;
  birthDate: Date;
  phone: string | null;
  email?: string | null;
};

export type RegistrationIdentity = {
  firstName: string;
  lastName: string;
  birthDate: Date;
  phone: string;
  email: string | null;
};

export function normalizePhoneDigits(value: string | null | undefined) {
  const digits = value?.replace(/\D/g, "") ?? "";
  return digits.startsWith("00") ? digits.slice(2) : digits;
}

/** Signals a possible match only; it must never be used as an automatic identity decision. */
export function isPossibleDuplicateCandidate(candidate: DuplicateCandidate, request: RegistrationIdentity) {
  const exactIdentity = candidate.firstName.trim().toLocaleLowerCase("fr-FR") === request.firstName.trim().toLocaleLowerCase("fr-FR")
    && candidate.lastName.trim().toLocaleLowerCase("fr-FR") === request.lastName.trim().toLocaleLowerCase("fr-FR")
    && candidate.birthDate.toISOString().slice(0, 10) === request.birthDate.toISOString().slice(0, 10);
  const requestedPhone = normalizePhoneDigits(request.phone);
  const samePhone = requestedPhone.length >= 8 && normalizePhoneDigits(candidate.phone) === requestedPhone;
  const sameEmail = Boolean(request.email && candidate.email && request.email.trim().toLocaleLowerCase("fr-FR") === candidate.email.trim().toLocaleLowerCase("fr-FR"));
  return exactIdentity || samePhone || sameEmail;
}
