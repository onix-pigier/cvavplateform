import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";

const databaseUrl = process.env.TEST_DATABASE_URL;
const functionalTest = databaseUrl ? test : test.skip;

functionalTest("la sauvegarde se restaure à l’identique, garde les 30 dernières, et une différence est signalée", () => {
  assertTestDatabaseUrl(databaseUrl);
  const place = mkdtempSync(join(tmpdir(), "cvav-essai-"));
  const folder = join(place, "sauvegardes");
  const temporary = join(place, "tmp");
  mkdirSync(folder);
  mkdirSync(temporary);
  const run = (command: string) => spawnSync(process.execPath, ["--import", "tsx", "scripts/backup.ts", command, "--base", "app_test", "--dossier", folder], { env: { ...process.env, DATABASE_URL: databaseUrl, TMPDIR: temporary }, encoding: "utf8" });
  try {
    for (let index = 0; index < 30; index++) writeFileSync(join(folder, `app_test-20200101-0000${String(index).padStart(2, "0")}.dump`), "ancienne");
    writeFileSync(join(folder, "note.txt"), "fichier de quelqu’un d’autre");

    const saved = run("sauvegarder");
    assert.equal(saved.status, 0, saved.stderr);
    const dumps = readdirSync(folder).filter((file) => file.endsWith(".dump")).sort();
    assert.equal(dumps.length, 30, "la plus ancienne est supprimée");
    assert.ok(!dumps.includes("app_test-20200101-000000.dump") && readdirSync(folder).includes("note.txt"));
    assert.equal(statSync(join(folder, dumps.at(-1)!)).mode & 0o777, 0o600, "lisible par son seul propriétaire");

    const verified = run("verifier");
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /lignes identiques à l'original/);

    // Un contenu différent, à nombre de lignes égal, doit être vu.
    const marks = join(folder, dumps.at(-1)!.replace(/dump$/, "json"));
    const content = JSON.parse(readFileSync(marks, "utf8"));
    content["public.paroisses"] = content["public.paroisses"].replace(/:.*/, ":1");
    writeFileSync(marks, JSON.stringify(content));
    const different = run("verifier");
    assert.equal(different.status, 1);
    assert.match(different.stderr, /ÉCHEC : .*public\.paroisses/);
    assert.deepEqual(readdirSync(temporary).filter((file) => file.startsWith("cvav-verif-")), [], "le serveur temporaire est effacé, même après un échec");
  } finally {
    rmSync(place, { recursive: true });
  }
});
