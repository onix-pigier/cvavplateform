import test from "node:test";
import assert from "node:assert/strict";
import { roleDestination, roleHomePath, safeNextPath } from "../../lib/role-home";

test("un militant arrive sur son tableau de bord", () => {
  assert.equal(roleHomePath([{ roleCode: "MILITANT", scopeId: "p1" }]), "/militant/dashboard");
});

test("un rôle responsable arrive sur l'espace admin de son périmètre", () => {
  assert.equal(roleHomePath([{ roleCode: "ADMIN_DOYENNE", scopeId: "d 1" }]), "/admin/dashboard?role=ADMIN_DOYENNE&scopeId=d%201");
});

test("plusieurs rôles, aucun rôle ou parrain seul : choix sur /espace", () => {
  assert.equal(roleHomePath([]), "/espace");
  assert.equal(roleHomePath([{ roleCode: "MILITANT", scopeId: "p1" }, { roleCode: "CHEF", scopeId: "t1" }]), "/espace");
  assert.equal(roleHomePath([{ roleCode: "PARRAIN_MARRAINE", scopeId: "x" }]), "/espace");
});

test("roleDestination sert aussi le sélecteur de /espace", () => {
  assert.equal(roleDestination("PARRAIN_MARRAINE", null), "/espace/profil");
  assert.equal(roleDestination("CHEF", null), "/admin/dashboard?role=CHEF&scopeId=");
});

test("?next= : redirections ouvertes refusées après normalisation", () => {
  for (const raw of ["/.//evil.com", "/a/..//evil.com", "/%2e//evil.com", "//evil.com", "/\\evil.com", "https://evil.com/admin", "/\t/evil.com"]) {
    assert.equal(safeNextPath(raw), null, raw);
  }
});

test("?next= : seuls les espaces internes connus sont suivis", () => {
  assert.equal(safeNextPath("/admin/pre-inscriptions?x=1#a"), "/admin/pre-inscriptions?x=1#a");
  assert.equal(safeNextPath("/militant"), "/militant");
  assert.equal(safeNextPath("/espace/profil"), "/espace/profil");
  assert.equal(safeNextPath("/login"), null);
  assert.equal(safeNextPath("/change-password"), null);
  assert.equal(safeNextPath("/administrateur"), null);
  assert.equal(safeNextPath(""), null);
});
