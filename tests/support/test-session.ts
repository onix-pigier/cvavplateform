import { createHash, randomBytes, randomUUID } from "node:crypto";

// Sessions de test réelles (table `sessions`), au même format que lib/auth.ts.
// Le serveur de test tourne en mode développement : cookies sans préfixe __Host-.
export const TEST_SESSION_COOKIE = "cvav_session";
export const TEST_PASSWORD_CHANGE_COOKIE = "cvav_setup";

type Query = (sql: string, params: unknown[]) => Promise<unknown>;

/** Crée une session en base et renvoie la valeur du cookie (jeton en clair). */
export async function insertTestSession(
  query: Query,
  account: { id: string; sessionVersion: number },
  options: { kind?: "STANDARD" | "PASSWORD_CHANGE"; ttlMs?: number; method?: "PASSWORD" | "GOOGLE" | "RECOVERY" } = {},
): Promise<{ token: string; cookie: string; sessionId: string }> {
  const token = randomBytes(32).toString("base64url");
  const sessionId = randomUUID();
  const kind = options.kind ?? "STANDARD";
  const expiresAt = new Date(Date.now() + (options.ttlMs ?? 30 * 60 * 1000));
  await query(
    `INSERT INTO sessions (id, "tokenHash", "accountId", kind, method, "sessionVersion", "expiresAt", "absoluteExpiresAt", device)
     VALUES ($1, $2, $3, $4::"SessionKind", $7::"AuthMethod", $5, $6, $6, 'Tests automatisés')`,
    [sessionId, createHash("sha256").update(token).digest("hex"), account.id, kind, account.sessionVersion, expiresAt, options.method ?? "PASSWORD"],
  );
  const cookieName = kind === "PASSWORD_CHANGE" ? TEST_PASSWORD_CHANGE_COOKIE : TEST_SESSION_COOKIE;
  return { token, cookie: `${cookieName}=${token}`, sessionId };
}
