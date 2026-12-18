// Adresse IP du client pour la limite de débit et la traçabilité d'audit.
//
// `X-Forwarded-For` est une liste « client, proxy1, proxy2 » : chaque proxy
// AJOUTE à droite l'adresse qu'il voit. La valeur la plus à gauche est donc
// fournie par le client et forgeable ; seule celle écrite par notre proxy de
// confiance ne l'est pas. On lit l'entrée posée par le proxy le plus externe :
// la N-ième en partant de la droite, N = TRUSTED_PROXY_COUNT (1 par défaut,
// un seul reverse proxy devant l'application).
// Sans aucun proxy devant Next.js, l'en-tête reste forgeable : configurer
// alors un proxy qui l'écrase ou l'ajoute (cf. .env.example).

type HeaderReader = { get(name: string): string | null };

let invalidCountWarned = false;

export function trustedProxyCount(raw = process.env.TRUSTED_PROXY_COUNT) {
  const value = Number(raw);
  if (raw?.trim() && Number.isInteger(value) && value >= 1 && value <= 10) return value;
  // Valeur fournie mais invalide : repli sur 1, signalé une seule fois par processus.
  if (raw?.trim() && !invalidCountWarned) {
    invalidCountWarned = true;
    console.warn("TRUSTED_PROXY_COUNT invalide (entier de 1 à 10 attendu) : repli sur 1 proxy de confiance.");
  }
  return 1;
}

export function clientIp(headers: HeaderReader, proxies = trustedProxyCount()): string | null {
  const entries = (headers.get("x-forwarded-for") ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
  if (!entries.length) return null;
  // Chaîne plus courte que prévu : on garde l'entrée la plus à gauche disponible.
  return entries[Math.max(0, entries.length - proxies)] ?? null;
}
