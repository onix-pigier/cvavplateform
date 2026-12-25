import { randomBytes } from "node:crypto";
import type { Browser, BrowserContext, Page, Route } from "@playwright/test";

/** Remplace le script de Cloudflare : donne aussitôt le jeton des clés d'essai, que le serveur fait vérifier pour de vrai. */
export const TURNSTILE_TEST_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
const turnstileStub = `window.turnstile = {
  render(box) { box.innerHTML = '<input type="hidden" name="cf-turnstile-response" value="${TURNSTILE_TEST_TOKEN}">'; return "essai"; },
  remove() {},
};`;
export const TURNSTILE_URLS = "https://challenges.cloudflare.com/turnstile/**";
export const serveTurnstileStub = (route: Route) => route.fulfill({ status: 200, contentType: "text/javascript", body: turnstileStub });

const googleFontHosts = new Set(["fonts.googleapis.com", "fonts.gstatic.com"]);

/**
 * Onglets isolés pour un test E2E :
 * - chaque onglet a sa propre adresse (X-Forwarded-For, lue par lib/client-ip.ts),
 *   pour que les limites de débit d'un test ne bloquent pas les autres ;
 * - les ressources tierces sont servies vides (test hermétique) mais comptées,
 *   pour prouver qu'aucune police n'est demandée à Google ;
 * - les erreurs de console et de rendu sont relevées, jamais masquées.
 */
export function e2eHarness(browser: Browser, baseUrl: string, viewport = { width: 360, height: 800 }) {
  const origin = new URL(baseUrl).origin;
  const contexts: BrowserContext[] = [];
  const errors: string[] = [];
  const googleFontRequests: string[] = [];

  async function open(ip = randomIp()) {
    const context = await browser.newContext({ viewport, extraHTTPHeaders: { "x-forwarded-for": ip } });
    contexts.push(context);
    await context.route((url) => url.origin !== origin, (route) => {
      if (googleFontHosts.has(new URL(route.request().url()).hostname)) googleFontRequests.push(route.request().url());
      return route.fulfill({ status: 200, body: "" });
    });
    await context.route(TURNSTILE_URLS, serveTurnstileStub);
    const page = await context.newPage();
    page.on("console", (message) => { if (message.type() === "error") errors.push(`[console] ${new URL(page.url()).pathname} : ${message.text().slice(0, 600)}`); });
    page.on("pageerror", (error) => errors.push(`[pageerror] ${new URL(page.url()).pathname} : ${error.message.slice(0, 600)}`));
    return page;
  }

  async function close() {
    for (const context of contexts.splice(0)) await context.close();
  }

  return { open, close, errors, googleFontRequests };
}

export function randomIp() {
  const [a, b, c] = randomBytes(3);
  return `10.${a}.${b}.${(c! % 250) + 2}`;
}

export async function login(page: Page, baseUrl: string, username: string, secret: string, next?: string) {
  await page.goto(`${baseUrl}/login${next === undefined ? "" : `?next=${encodeURIComponent(next)}`}`);
  await page.getByLabel("Numéro de membre").fill(username);
  await page.getByLabel("Mot de passe", { exact: true }).fill(secret);
  await page.getByRole("button", { name: "Se connecter" }).click();
}
