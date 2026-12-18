import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

const publicFiles = [
  "app/(public)/page.tsx",
  "app/(public)/paroisses/page.tsx",
  "app/(public)/portail.css",
  "components/portal/LandingHero.tsx",
  "components/portal/ActivityTicker.tsx",
  "components/portal/DeaneryBento.tsx",
  "app/(public)/doyennes/[id]/page.tsx",
  "app/(public)/paroisses/[id]/page.tsx",
  "app/(public)/pre-inscription/page.tsx",
  "components/portal/PublicContact.tsx",
  "components/portal/form-styles.ts",
  "components/registration/PreRegistrationForm.tsx",
];

test("les pages publiques ne réintroduisent pas les motifs visuels exclus", async () => {
  const source = await Promise.all(publicFiles.map((file) => readFile(join(process.cwd(), file), "utf8")));
  const combined = source.join("\n");

  assert.doesNotMatch(combined, /gradient|glassmorphism|backdrop-blur|material-symbols/i);
});
