import { expect as baseExpect, test } from "@playwright/test";
import { expectAdminMenu } from "../support/admin-panel";
import { e2eHarness, login } from "../support/e2e-harness";

// Accès de secours : l'admin paroissial délivre un code au chef, le chef ne
// voit que les activités de son équipe, l'admin révoque et le code ne sert plus.
const baseUrl = process.env.TEST_BASE_URL;
const password = process.env.CVAV_TEST_PASSWORD;
if (!baseUrl || !password) throw new Error("Configuration E2E de test incomplète.");

const expect = baseExpect.configure({ timeout: 30_000 });

test("accès de secours d'un chef : délivrance, appel seulement, révocation", async ({ browser }) => {
  test.setTimeout(240_000);
  const harness = e2eHarness(browser, baseUrl, { width: 1280, height: 900 });
  try {
    const admin = await harness.open();
    await login(admin, baseUrl, "test-admin-paroisse", password);
    await admin.waitForURL((url) => url.pathname !== "/login");
    await admin.goto(`${baseUrl}/admin/acces`);
    const section = admin.getByRole("region", { name: "Accès de secours des responsables" });
    const chefRow = section.getByRole("listitem").filter({ hasText: "test-chef-equipe" });
    await chefRow.getByLabel("Motif (obligatoire)").fill("Test automatisé : responsable sans smartphone pour l’appel");
    await chefRow.getByLabel("Durée (jours)").fill("2");
    await chefRow.getByRole("button", { name: /Délivrer un code|Remplacer le code/ }).click();
    const code = (await chefRow.locator("code").textContent())?.trim() ?? "";
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    const chef = await harness.open();
    await chef.goto(`${baseUrl}/acces-secours`);
    await chef.getByLabel("Numéro de membre").fill("test-chef-equipe");
    await chef.getByLabel("Code de secours").fill(code.toLowerCase().replace(/-/g, " "));
    await chef.getByRole("button", { name: "Ouvrir l’accès de secours" }).click();
    await chef.waitForURL((url) => url.pathname === "/admin/activites");
    await expect(chef.getByRole("link", { name: "Activités et appel" }).first()).toBeAttached();
    await chef.waitForLoadState("networkidle");
    await expectAdminMenu(chef, ["Activités et appel"]);
    for (const name of ["Membres", "Mes membres"]) await expect(chef.getByRole("link", { name, exact: true })).toHaveCount(0);
    await expect(chef.getByRole("searchbox", { name: "Rechercher dans le panel" })).toHaveCount(0);
    for (const path of ["/admin/personnes", "/admin/dashboard", "/espace"]) {
      await chef.goto(`${baseUrl}${path}`);
      expect(new URL(chef.url()).pathname, path).toBe("/admin/activites");
    }

    // Révocation par l'admin : la session de secours tombe, le code est refusé.
    await admin.reload();
    await admin.getByRole("region", { name: "Accès de secours des responsables" }).getByRole("listitem").filter({ hasText: "test-chef-equipe" }).getByRole("button", { name: "Révoquer le code" }).click();
    await expect(admin.getByRole("region", { name: "Accès de secours des responsables" }).getByRole("listitem").filter({ hasText: "test-chef-equipe" }).getByRole("button", { name: "Révoquer le code" })).toHaveCount(0);
    await chef.goto(`${baseUrl}/admin/activites`);
    await chef.waitForURL((url) => url.pathname === "/login");

    await chef.goto(`${baseUrl}/acces-secours`);
    await chef.getByLabel("Numéro de membre").fill("test-chef-equipe");
    await chef.getByLabel("Code de secours").fill(code);
    await chef.getByRole("button", { name: "Ouvrir l’accès de secours" }).click();
    await expect(chef.getByRole("alert").filter({ hasText: "Numéro de membre ou code" })).toContainText("incorrect, expiré ou révoqué");
  } finally {
    await harness.close();
    expect.soft(harness.errors).toEqual([]);
  }
});
