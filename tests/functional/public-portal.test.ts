import test from "node:test";
import assert from "node:assert/strict";

const baseUrl = process.env.TEST_BASE_URL;
const functionalTest = baseUrl ? test : test.skip;

for (const path of ["/", "/paroisses", "/robots.txt", "/sitemap.xml"]) {
  functionalTest(`le parcours public répond sur ${path}`, async () => {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200);
    assert.ok((await response.text()).length > 0);
  });
}

const postJson = (path: string, body: string) => fetch(`${baseUrl}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body });

functionalTest("le pot de miel du contact est accepté en silence, sans révéler le piège", async () => {
  const response = await postJson("/api/public/contact", JSON.stringify({ fullName: "Robot Spam", email: "robot@example.org", subject: "OTHER", message: "message de robot", consent: true, website: "http://spam.example" }));
  assert.equal(response.status, 200);
});

functionalTest("un corps JSON malformé renvoie 422, jamais 500", async () => {
  for (const path of ["/api/public/contact", "/api/public/newsletter"]) {
    const response = await postJson(path, "{pas du json");
    assert.equal(response.status, 422, path);
  }
});

functionalTest("un numéro d’attestation au pourcentage malformé est refusé proprement, sans exposer de données", async () => {
  // Next rejette l'URL malformée avant la page (400 ici ; 500 en production, limite de Next documentée dans docs/DEPLOIEMENT_SECURITE.md) :
  // aucune requête base ni contenu d'attestation n'est atteint.
  const response = await fetch(`${baseUrl}/verify/%E0%A4%A`);
  assert.ok([400, 404].includes(response.status), `statut ${response.status}`);
  assert.doesNotMatch(await response.text(), /uniqueNumber|DAL-\d{4}/, "aucune donnée d'attestation ne doit fuiter");
});
