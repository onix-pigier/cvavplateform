import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { curvePath, valueScale } from "../../lib/chart";
import { toCsv } from "../../lib/csv";
import { encodePhoto, encodeWidePhoto } from "../../lib/members/photo";
import { initials } from "../../lib/portal/directory";

test("chart scale starts at zero, uses whole steps and holds the highest value", () => {
  assert.deepEqual(valueScale(0), { max: 1, ticks: [0, 1] });
  assert.deepEqual(valueScale(3).ticks, [0, 1, 2, 3]);
  for (const highest of [1, 4, 5, 7, 12, 99, 101, 2500]) {
    const { max, ticks } = valueScale(highest);
    assert.ok(max >= highest && ticks.length <= 5 && ticks.every(Number.isInteger), String(highest));
  }
});

test("chart curve passes through every point and never dips below a flat zero", () => {
  assert.equal(curvePath([]), "");
  const path = curvePath([{ x: 0, y: 100 }, { x: 10, y: 100 }, { x: 20, y: 0 }, { x: 30, y: 100 }]);
  const values = [...path.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((match) => Number(match[2]));
  assert.ok(values.every((y) => y >= 0 && y <= 100), path);
  for (const point of ["0,100", "10,100", "20,0", "30,100"]) assert.ok(path.includes(point), point);
});

test("CSV keeps accents, quotes separators and neutralises formulas", () => {
  assert.equal(toCsv([["Prénom", 3, null], ['a;"b"', "=1+1", " +225"]]), '\uFEFFPrénom;3;\r\n"a;""b""";\'=1+1;\' +225\r\n');
});

test("photos are re-encoded without device data; other files are refused", async () => {
  const source = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#888" } }).withExif({ IFD0: { Make: "Téléphone" } }).jpeg().toBuffer();
  const portrait = await encodePhoto(source);
  const image = await sharp(portrait!.image).metadata();
  assert.deepEqual([image.format, image.width, image.height, image.exif], ["webp", 480, 480, undefined]);
  assert.equal((await sharp(portrait!.thumbnail).metadata()).width, 96);
  const wide = await sharp((await encodeWidePhoto(source))!).metadata();
  assert.deepEqual([wide.format, wide.width, wide.height, wide.exif], ["webp", 1600, 800, undefined]);
  for (const bad of ["pas une photo", '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script/></svg>']) {
    assert.equal(await encodePhoto(Buffer.from(bad)), null);
    assert.equal(await encodeWidePhoto(Buffer.from(bad)), null);
  }
});

test("initials use the first and last words of a name", () => {
  assert.equal(initials(" marie Ange Kouamé "), "MK");
  assert.equal(initials("Aya"), "A");
  assert.equal(initials(""), "");
});
