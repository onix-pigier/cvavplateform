import { expect as baseExpect, test } from "@playwright/test";
import { e2eHarness, login } from "../support/e2e-harness";

// La galerie /ecrans (anciennes maquettes) est réservée aux administrateurs.
const baseUrl = process.env.TEST_BASE_URL;
const password = process.env.CVAV_TEST_PASSWORD;
if (!baseUrl || !password) throw new Error("Configuration E2E de test incomplète.");

const expect = baseExpect.configure({ timeout: 30_000 });

test("/ecrans : visiteur et militant refusés, administrateur admis", async ({ browser }) => {
  test.setTimeout(180_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    const visitor = await harness.open();
    await visitor.goto(`${baseUrl}/ecrans`);
    await expect(visitor).toHaveURL(/\/login(\?|$)/);

    const militant = await harness.open();
    await login(militant, baseUrl, "test-militant", password);
    await militant.waitForURL((url) => url.pathname !== "/login");
    for (const path of ["/ecrans", "/ecrans/landing"]) {
      await militant.goto(`${baseUrl}${path}`);
      await militant.waitForLoadState("domcontentloaded");
      expect(new URL(militant.url()).pathname, path).not.toMatch(/^\/ecrans/);
    }

    const admin = await harness.open();
    await login(admin, baseUrl, "test-admin-paroisse", password);
    await admin.waitForURL((url) => url.pathname !== "/login");
    await admin.goto(`${baseUrl}/ecrans`);
    await expect(admin.getByRole("heading", { name: "Galerie des écrans" })).toBeVisible();
    expect(new URL(admin.url()).pathname).toBe("/ecrans");
  } finally {
    await harness.close();
    expect.soft(harness.errors).toEqual([]);
  }
});
