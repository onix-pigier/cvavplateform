import { expect as baseExpect, test } from "@playwright/test";
import { e2eHarness, login, randomIp } from "../support/e2e-harness";

// Connexion réelle par /login : destination après connexion (?next=) et
// limites de tentatives. Chaque onglet a sa propre adresse (X-Forwarded-For).
const baseUrl = process.env.TEST_BASE_URL;
const password = process.env.CVAV_TEST_PASSWORD;
if (!baseUrl || !password) throw new Error("Configuration E2E de test incomplète.");

const expect = baseExpect.configure({ timeout: 30_000 });
const tooMany = "Trop de tentatives. Réessayez dans quelques minutes.";
const invalid = "Numéro de membre ou mot de passe incorrect.";

test("?next= ne suit que les chemins internes autorisés après normalisation", async ({ browser }) => {
  test.setTimeout(240_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    const cases = [
      { next: "/.//evil.com", expected: "/militant/dashboard" },
      { next: "/a/..//evil.com", expected: "/militant/dashboard" },
      { next: "/%2e//evil.com", expected: "/militant/dashboard" },
      { next: "/espace/profil", expected: "/espace/profil" },
    ];
    for (const { next, expected } of cases) {
      const page = await harness.open();
      await login(page, baseUrl, "test-militant", password, next);
      await page.waitForURL((url) => url.pathname !== "/login");
      const landed = new URL(page.url());
      expect.soft(`${landed.origin}${landed.pathname}`, `next=${next}`).toBe(`${new URL(baseUrl).origin}${expected}`);
    }
  } finally {
    await harness.close();
    expect.soft(harness.errors).toEqual([]);
  }
});

test("5 échecs depuis une adresse bloquent ce compte pour cette adresse seulement, avec un message identique", async ({ browser }) => {
  test.setTimeout(180_000);
  const harness = e2eHarness(browser, baseUrl);
  const username = "test-target-militant";
  try {
    const fromA = await harness.open(randomIp());
    const blocked = fromA.getByText(tooMany, { exact: true });
    // Identifiant inconnu et mauvais mot de passe : même réponse.
    await login(fromA, baseUrl, `inconnu-${randomIp()}`, "mauvais-secret-123");
    await expect(fromA.getByText(invalid).first()).toBeVisible();
    for (let attempt = 1; attempt <= 5; attempt++) {
      await login(fromA, baseUrl, username, `mauvais-secret-${attempt}`);
      await expect(fromA.getByText(invalid).first()).toBeVisible();
    }
    // 6e essai depuis A : bloqué, même avec le bon mot de passe, et même message qu’un mauvais.
    await login(fromA, baseUrl, username, password);
    await expect(blocked).toBeVisible();
    expect(new URL(fromA.url()).pathname).toBe("/login");
    await login(fromA, baseUrl, username, "mauvais-secret-7");
    await expect(blocked).toBeVisible();
    await fromA.screenshot({ path: "test-results/pre-registration/mobile-g-01-connexion-bloquee.png", fullPage: true, caret: "initial" });

    // Depuis B, le bon mot de passe ouvre l’espace.
    const fromB = await harness.open(randomIp());
    await login(fromB, baseUrl, username, password);
    await fromB.waitForURL(/\/militant\/dashboard/);
  } finally {
    await harness.close();
    expect.soft(harness.errors).toEqual([]);
  }
});
