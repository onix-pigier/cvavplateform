import test from "node:test";
import assert from "node:assert/strict";
import { authorizationPolicy } from "../../modules/activities/authorization-policy";

test("activity types without prior authorization remain on the normal workflow", () => {
  assert.equal(authorizationPolicy({ requiresAuthorization: false, scopeType: "EQUIPE" }), null);
});

test("authorization policy returns stable request-type codes by activity scope", () => {
  assert.deepEqual(authorizationPolicy({ requiresAuthorization: true, scopeType: "EQUIPE" }), {
    requiredValidationLevel: "PAROISSE",
    requestTypeCode: "ACTIVITY_AUTHORIZATION_PARISH",
  });
  assert.deepEqual(authorizationPolicy({ requiresAuthorization: true, scopeType: "SECTION" }), {
    requiredValidationLevel: "PAROISSE",
    requestTypeCode: "ACTIVITY_AUTHORIZATION_PARISH",
  });
  assert.deepEqual(authorizationPolicy({ requiresAuthorization: true, scopeType: "DOYENNE" }), {
    requiredValidationLevel: "DOYENNE",
    requestTypeCode: "ACTIVITY_AUTHORIZATION_DEANERY",
  });
  assert.deepEqual(authorizationPolicy({ requiresAuthorization: true, scopeType: "DIOCESE" }), {
    requiredValidationLevel: "DIOCESE",
    requestTypeCode: "ACTIVITY_AUTHORIZATION_DIOCESE",
  });
});
