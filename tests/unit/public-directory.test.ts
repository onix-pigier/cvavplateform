import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { matchesDirectoryQuery, normalizeSearchText, plural, stripDeaneryPrefix, summarizeDirectory } from "../../lib/portal/directory";
import { getDeaneryCover, getParishCoverPhoto } from "../../lib/portal/public-photos";

const fields = { parish: "Divine Miséricorde", ville: "Bouaflé", doyenne: "Doyenné Mgr Maurice Konan Kouassi" };

test("search ignores accents, case, hyphens and extra spaces", () => {
  assert.equal(normalizeSearchText("  Saint-Michel-Archange  "), "saint michel archange");
  assert.equal(normalizeSearchText("BOUAFLÉ"), "bouafle");
  assert.equal(normalizeSearchText("Notre-Dame de l’Assomption"), "notre dame de l assomption");
});

test("search matches parish name, city or deanery", () => {
  assert.equal(matchesDirectoryQuery("misericorde", fields), true);
  assert.equal(matchesDirectoryQuery("BOUAFLE", fields), true);
  assert.equal(matchesDirectoryQuery("doyenne mgr maurice", fields), true);
  assert.equal(matchesDirectoryQuery("Sinfra", fields), false);
  assert.equal(matchesDirectoryQuery("   ", fields), true);
});

test("deanery with a patron portrait uses the portrait", () => {
  const cover = getDeaneryCover({ id: "doyenne-doyenne-mgr-maurice-konan-kouassi", name: "Doyenné Mgr Maurice Konan Kouassi" }, []);
  assert.deepEqual(cover && { kind: cover.kind, alt: cover.alt, subject: cover.subject }, { kind: "portrait", alt: "Portrait de Mgr Maurice Konan Kouassi", subject: "Mgr Maurice Konan Kouassi" });
});

test("deanery without portrait prefers a confirmed parish photo, else null", () => {
  const cover = getDeaneryCover({ id: "doyenne-doyenne-jean-paul-benoit", name: "Doyenné Jean-Paul Benoit" }, [
    { id: "paroisse-inconnue", name: "Aaa", confidence: "CONFIRMED_CURRENT", cover: null },
    { id: "paroisse-doyenne-mgr-alphonse-kirmann-saint-bernard", name: "Saint-Bernard", confidence: "OFFICIAL_HISTORICAL", cover: getParishCoverPhoto("paroisse-doyenne-mgr-alphonse-kirmann-saint-bernard") },
    { id: "paroisse-doyenne-jean-paul-benoit-saint-martin", name: "Saint-Martin", confidence: "CONFIRMED_CURRENT", villeName: "Daloa", cover: getParishCoverPhoto("paroisse-doyenne-jean-paul-benoit-saint-martin") },
  ]);
  assert.equal(cover?.kind, "eglise");
  assert.equal(cover?.src, getParishCoverPhoto("paroisse-doyenne-jean-paul-benoit-saint-martin"));
  assert.equal(cover?.alt, "Église de la paroisse Saint-Martin (Daloa)");
  assert.equal(cover?.subject, "Saint-Martin");
  assert.equal(getDeaneryCover({ id: "doyenne-sans-photo", name: "Doyenné sans photo" }, [{ id: "paroisse-inconnue", name: "Aaa", confidence: "CONFIRMED_CURRENT", cover: null }]), null);
});

test("a photo sent from the panel comes before the patron portrait", () => {
  const cover = getDeaneryCover({ id: "doyenne-doyenne-mgr-maurice-konan-kouassi", name: "Doyenné Mgr Maurice Konan Kouassi", cover: "/api/public/photos/x" }, []);
  assert.deepEqual(cover, { src: "/api/public/photos/x", kind: "eglise", alt: "Photo du doyenné Mgr Maurice Konan Kouassi", subject: null });
});

test("every linked public photo exists on disk", () => {
  const ids = [
    "paroisse-doyenne-jean-paul-benoit-sainte-marie-mere-de-dieu",
    "paroisse-doyenne-jean-paul-benoit-saint-martin",
    "paroisse-doyenne-jean-paul-benoit-saint-luc",
    "paroisse-doyenne-mgr-maurice-konan-kouassi-saint-augustin",
    "paroisse-doyenne-mgr-maurice-konan-kouassi-divine-misericorde",
    "paroisse-doyenne-mgr-pierre-marie-coty-saint-michel-archange",
  ];
  for (const id of ids) {
    const src = getParishCoverPhoto(id);
    assert.ok(src, id);
    assert.ok(existsSync(join(process.cwd(), "public", decodeURIComponent(src))), src);
  }
});

test("directory summary counts places and confidence levels without people", () => {
  const summary = summarizeDirectory([
    {
      id: "doyenne-doyenne-mgr-maurice-konan-kouassi",
      name: "Doyenné Mgr Maurice Konan Kouassi",
      paroisses: [
        { id: "p1", name: "Saint-Augustin", confidence: "HISTORICAL_TO_VERIFY", ville: { name: "Bouaflé" }, cover: null },
        { id: "p2", name: "Divine Miséricorde", confidence: "HISTORICAL_TO_VERIFY", ville: { name: "Bouaflé" }, cover: null },
        { id: "p3", name: "Saint-Jean", confidence: "CONFIRMED_CURRENT", ville: { name: "Gonaté" }, cover: null },
        { id: "p4", name: "Saint-François d'Assise", confidence: "HISTORICAL_TO_VERIFY", ville: { name: "Bonon" }, cover: null },
      ],
    },
    { id: "doyenne-vide", name: "Doyenné vide", paroisses: [] },
  ]);
  const [konan, vide] = summary.doyennes;
  assert.ok(konan && vide);
  assert.equal(konan.parishCount, 4);
  assert.deepEqual(konan.villes, ["Bonon", "Bouaflé", "Gonaté"]);
  assert.deepEqual(konan.confidenceCounts, { CONFIRMED_CURRENT: 1, OFFICIAL_HISTORICAL: 0, HISTORICAL_TO_VERIFY: 3, TO_DOCUMENT: 0 });
  assert.equal(konan.cover?.kind, "portrait");
  assert.equal(vide.cover, null);
  assert.deepEqual(summary.totals, { doyennes: 2, paroisses: 4, confidenceCounts: { CONFIRMED_CURRENT: 1, OFFICIAL_HISTORICAL: 0, HISTORICAL_TO_VERIFY: 3, TO_DOCUMENT: 0 } });
  assert.deepEqual(Object.keys(konan).sort(), ["confidenceCounts", "cover", "id", "name", "parishCount", "villes"]);
});

test("shared wording helpers: plural and deanery prefix", () => {
  assert.equal(plural(1, "paroisse"), "1 paroisse");
  assert.equal(plural(0, "équipe"), "0 équipe");
  assert.equal(plural(3, "doyenné"), "3 doyennés");
  assert.equal(stripDeaneryPrefix("Doyenné Louis Blé"), "Louis Blé");
  assert.equal(stripDeaneryPrefix("Secteur pastoral"), "Secteur pastoral");
});
