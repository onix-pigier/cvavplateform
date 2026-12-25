import type pg from "pg";
import { expect, type Page } from "@playwright/test";

/** Entrées visibles du menu, dans l'ordre : menu déroulant à 360 px, colonne de gauche en bureau. */
export async function expectAdminMenu(page: Page, labels: string[]) {
  for (const viewport of [{ width: 360, height: 800 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(viewport);
    const menu = page.locator("summary", { hasText: /^Menu$/ });
    if (viewport.width < 1024) await menu.click();
    const links = page.getByRole("navigation", { name: "Navigation d’administration" }).filter({ visible: true }).getByRole("link");
    await expect(links, `menu à ${viewport.width} px`).toHaveText(labels.map((label) => new RegExp(`^${label}(\\d+ à traiter)?$`)));
    if (viewport.width < 1024) await menu.click();
  }
}

// Les fichiers E2E tournent en parallèle sur la même base : ceux qui comparent
// tout l'annuaire prennent ce verrou partagé, celui qui le modifie l'exclusif.
const DIRECTORY_LOCK = 20261220;
export const lockDirectoryForReading = (db: pg.Client) => db.query(`SELECT pg_advisory_lock_shared(${DIRECTORY_LOCK})`);
export const unlockDirectory = (db: pg.Client) => db.query(`SELECT pg_advisory_unlock(${DIRECTORY_LOCK})`);
/** Sans file d'attente : un lecteur n'attend jamais derrière une écriture qui n'a pas commencé. */
export async function lockDirectoryForWriting(db: pg.Client) {
  await expect.poll(async () => (await db.query(`SELECT pg_try_advisory_lock(${DIRECTORY_LOCK}) AS locked`)).rows[0].locked, { timeout: 900_000, intervals: [500] }).toBe(true);
}

/** Mots que l'écran ne dit plus (docs/PANEL_ADMIN.md) ; le nom et l'identifiant du compte de test « Chef Équipe » sont exclus. */
const FORBIDDEN_WORDS = /.*(\bchefs?\b|responsables? d[’']équipe|\bmutations?\b|\btransferts?\b).*/gi;

/**
 * Page propre, blocs repliés compris : titre, ni débordement horizontal, ni mot interdit,
 * et chaque champ visible a un libellé (le champ piège des robots, caché, est exclu).
 */
export async function expectCleanPage(page: Page, viewports: { width: number; height: number }[]) {
  // Le serveur de test compile une page à sa première visite.
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  const path = new URL(page.url()).pathname + new URL(page.url()).search.replace(/([?&])(role|scopeId)=[^&]*/g, "$1").replace(/[?&]+$/, "");
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    const seen = await page.evaluate(() => {
      const overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
      const folded = [...document.querySelectorAll<HTMLDetailsElement>("details:not([open])")];
      const closed = overflow();
      for (const item of folded) item.open = true;
      const unlabeled = [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea")]
        .filter((field) => field.type !== "hidden" && field.tabIndex !== -1 && !field.closest("[aria-hidden='true'], [hidden]") && field.getClientRects().length > 0)
        .filter((field) => !field.labels?.length && !field.getAttribute("aria-label") && !field.getAttribute("aria-labelledby") && !field.closest("label"))
        .map((field) => field.outerHTML.slice(0, 160));
      const result = { closed, opened: overflow(), text: document.body.innerText, unlabeled };
      for (const item of folded) item.open = false;
      return result;
    });
    const step = `${path} à ${viewport.width} px`;
    expect.soft(Math.max(seen.closed, seen.opened), `débordement horizontal : ${step}`).toBeLessThanOrEqual(0);
    const text = seen.text.replaceAll("Chef Équipe", "").replaceAll("test-chef-equipe", "");
    expect.soft(text.match(FORBIDDEN_WORDS), `vocabulaire interdit : ${step}`).toBeNull();
    expect.soft(seen.unlabeled, `champ sans libellé : ${step}`).toEqual([]);
  }
}
