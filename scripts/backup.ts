/**
 * Sauvegarde quotidienne d'une base et preuve qu'elle se restaure (docs/DEPLOIEMENT_SECURITE.md).
 *
 * npm run base:sauvegarder -- --base cvav_pilote     sauvegarde, puis garde les 30 dernières
 * npm run base:verifier -- --base cvav_pilote        restaure la dernière et la compare à l'original
 *
 * Le serveur et l'utilisateur viennent de DATABASE_URL ; seule la base est nommée ici.
 * La vérification restaure dans un serveur PostgreSQL temporaire, jamais dans celui de l'application.
 */
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";

const KEEP = 30;
const { values, positionals } = parseArgs({ allowPositionals: true, options: { base: { type: "string" }, dossier: { type: "string" } } });
const base = values.base ?? "";
if (!/^[a-z][a-z0-9_]{0,40}$/.test(base)) throw new Error("Indiquez la base : --base cvav_pilote");
const folder = values.dossier ?? join(homedir(), "cvav-backups", "quotidien", base);

function run(tool: string, args: string[], env: Record<string, string> = {}) {
  // stdio « ignore » en sortie : le serveur temporaire garderait sinon le tube ouvert.
  const result = spawnSync(tool, args, { env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${tool} a échoué : ${result.stderr.trim()}`);
}

/** Empreinte de chaque table : nombre de lignes et contenu, pas seulement le compte. */
async function fingerprint(db: pg.Client) {
  // Les dates s'écrivent selon le fuseau du serveur : le même des deux côtés.
  await db.query("SET TimeZone = 'UTC'");
  await db.query("SET DateStyle = 'ISO'");
  const { rows: tables } = await db.query<{ name: string }>(`SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1`);
  const result: Record<string, string> = {};
  for (const { name } of tables) {
    const { rows: [row] } = await db.query(`SELECT count(*) || ':' || coalesce(sum(('x' || substr(md5(t::text), 1, 15))::bit(60)::bigint), 0) AS mark FROM ${name} t`);
    result[name] = row.mark;
  }
  return result;
}

const backups = () => readdirSync(folder).filter((file) => new RegExp(`^${base}-\\d{8}-\\d{6}\\.dump$`).test(file)).sort();

async function backup() {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  chmodSync(folder, 0o700);
  const name = `${base}-${new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15)}`;
  const partial = join(folder, `${name}.partiel`);
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = `/${base}`;
  const db = new pg.Client({ connectionString: url.toString() });
  await db.connect();
  try {
    // Même instant pour l'empreinte et la sauvegarde, même si quelqu'un écrit pendant ce temps.
    await db.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows: [{ id }] } = await db.query("SELECT pg_export_snapshot() AS id");
    writeFileSync(partial, "", { mode: 0o600 });
    // Mot de passe par l'environnement : une ligne de commande est lisible par tous les utilisateurs du poste.
    run("pg_dump", ["--format=custom", `--snapshot=${id}`, `--file=${partial}`], { PGHOST: url.hostname, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: base });
    writeFileSync(join(folder, `${name}.json`), JSON.stringify(await fingerprint(db)), { mode: 0o600 });
    // Le nom définitif n'apparaît qu'une fois la sauvegarde complète.
    renameSync(partial, join(folder, `${name}.dump`));
  } finally {
    await db.end();
    rmSync(partial, { force: true });
  }
  for (const old of backups().slice(0, -KEEP)) for (const file of [old, old.replace(/dump$/, "json")]) rmSync(join(folder, file), { force: true });
  console.log(`Sauvegarde faite : ${join(folder, `${name}.dump`)} (${backups().length} gardées)`);
}

async function verify() {
  const last = backups().at(-1);
  if (!last) throw new Error(`Aucune sauvegarde dans ${folder}.`);
  const expected = JSON.parse(readFileSync(join(folder, last.replace(/dump$/, "json")), "utf8")) as Record<string, string>;
  // Serveur jetable, sans port réseau : seul le propriétaire de ce dossier (0700) peut s'y connecter.
  const place = mkdtempSync(join(tmpdir(), "cvav-verif-"));
  const data = join(place, "data");
  let started = false;
  try {
    run("initdb", ["--auth=trust", "--username=postgres", "--encoding=UTF8", "--no-sync", `--pgdata=${data}`]);
    run("pg_ctl", ["start", "--wait", `--pgdata=${data}`, `--log=${join(place, "journal")}`, `--options=-c listen_addresses= -c unix_socket_directories=${place} -c fsync=off`]);
    started = true;
    run("pg_restore", ["--exit-on-error", "--no-owner", "--no-privileges", "--dbname=postgres", join(folder, last)], { PGHOST: place, PGPORT: "5432", PGUSER: "postgres" });
    const db = new pg.Client({ host: place, port: 5432, user: "postgres", database: "postgres" });
    await db.connect();
    const restored = await fingerprint(db).finally(() => db.end());
    const different = [...new Set([...Object.keys(expected), ...Object.keys(restored)])].filter((table) => expected[table] !== restored[table]);
    if (different.length) throw new Error(`restauration différente de l'original : ${different.join(", ")}`);
    const lines = Object.values(restored).reduce((sum, mark) => sum + Number(mark.split(":")[0]), 0);
    console.log(`Restauration vérifiée : ${last}, ${Object.keys(restored).length} tables et ${lines} lignes identiques à l'original.`);
  } finally {
    if (started) run("pg_ctl", ["stop", "--wait", "--mode=immediate", `--pgdata=${data}`]);
    rmSync(place, { recursive: true, force: true });
  }
}

const command = { sauvegarder: backup, verifier: verify }[positionals[0] ?? ""];
if (!command) throw new Error("Commande attendue : sauvegarder ou verifier.");
command().catch((error: Error) => { console.error(`ÉCHEC : ${error.message}`); process.exitCode = 1; });
