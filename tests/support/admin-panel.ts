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
