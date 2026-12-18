import { consumeRateLimit } from "@/lib/rate-limit";

// Limites de connexion sur 15 minutes. La clé IP + identifiant freine le
// devinement ; la limite par IP freine le balayage de matricules ; le plafond
// par identifiant, plus haut, borne une attaque distribuée sans permettre à un
// tiers isolé de verrouiller un compte depuis une seule adresse.
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LIMITS = { perIpAndUsername: 5, perIp: 30, perUsername: 20 } as const;

export function loginRateLimitKeys(ip: string, username: string) {
  const id = username.toLocaleLowerCase("fr-FR");
  return [
    { key: `login:${ip}:${id}`, limit: LOGIN_LIMITS.perIpAndUsername },
    { key: `login-ip:${ip}`, limit: LOGIN_LIMITS.perIp },
    { key: `login-id:${id}`, limit: LOGIN_LIMITS.perUsername },
  ];
}

/** Consomme les trois compteurs ; refusé si l'un d'eux est dépassé. */
export function consumeLoginAttempt(ip: string, username: string) {
  return loginRateLimitKeys(ip, username)
    .map(({ key, limit }) => consumeRateLimit(key, limit, LOGIN_WINDOW_MS).allowed)
    .every(Boolean);
}
