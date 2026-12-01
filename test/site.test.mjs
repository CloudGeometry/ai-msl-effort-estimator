// Tests for the site's estimate model. Run: node --test
// The model lives inside web/report.html; this pulls it out and checks it, and checks
// that the calculator shows the same values at the calibration points.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const report = read("web/report.html");
const calc = read("web/calculator.html");

const between = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b));
const ctx = {};
vm.createContext(ctx);
vm.runInContext(between(report, "var FIXED", "// Safety ceiling"), ctx);
vm.runInContext(between(report, "function parseRepo", "function gh("), ctx);
const { runHours, tshirt, parseRepo, ANCHORS, FIXED } = ctx;
const full = (n) => Array.from(runHours(n).h);

test("at each calibration point the hours equal the measured range", () => {
  const expected = { 15: [1.9, 5.5], 67: [2.0, 6.2], 387: [2.7, 8.7], 2000: [3.7, 12.7] };
  for (const [n, exp] of Object.entries(expected)) assert.deepEqual(full(Number(n)), exp, `${n} lines`);
});

test("expected hours between the points", () => {
  const expected = {
    29: [1.9, 5.8], 31: [1.9, 5.8], 142: [2.3, 7.3], 149: [2.3, 7.3], 151: [2.3, 7.4], 190: [2.4, 7.7],
    934: [3.2, 10.8], 994: [3.3, 11.0], 1037: [3.3, 11.1], 1819: [3.6, 12.5],
  };
  for (const [n, exp] of Object.entries(expected)) assert.deepEqual(full(Number(n)), exp, `${n} lines`);
});

test("more lines never give fewer hours", () => {
  let prev = [0, 0];
  for (let n = 0; n <= 5000; n++) {
    const h = full(n);
    assert.ok(h[0] >= prev[0] && h[1] >= prev[1], `${n} lines: ${h} after ${prev}`);
    prev = h;
  }
});

test("no jump at the size borders", () => {
  for (const [a, b] of [[29, 31], [149, 151], [999, 1001]]) {
    assert.notEqual(tshirt(a), tshirt(b));
    for (const i of [0, 1]) assert.ok(Math.abs(full(b)[i] - full(a)[i]) < 0.2, `${a}/${b}`);
  }
});

test("over 2000 lines the hours hold and the PR is flagged", () => {
  assert.equal(runHours(2000).outside, false);
  assert.equal(runHours(2001).outside, true);
  assert.deepEqual(full(50000), full(2000));
  assert.deepEqual(full(0), full(15));
});

test("size borders", () => {
  assert.deepEqual([0, 29, 30, 149, 150, 999, 1000].map(tshirt), ["XS", "XS", "S", "S", "M", "M", "L"]);
});

test("repository link parsing", () => {
  const ok = { owner: "hyperdxio", repo: "hyperdx" };
  for (const v of ["https://github.com/hyperdxio/hyperdx", "https://github.com/hyperdxio/hyperdx.git",
    "github.com/hyperdxio/hyperdx/pulls", " hyperdxio/hyperdx "]) {
    assert.deepEqual({ ...parseRepo(v) }, ok, v);
  }
  assert.equal(parseRepo("not a link"), null);
});

test("calculator shows the report's values at the calibration points", () => {
  const m = calc.match(/const BANDS = (\{[\s\S]*?\n\});/);
  const bands = vm.runInNewContext("(" + m[1] + ")");
  const point = { XS: 15, S: 67, M: 387, L: 2000 };
  for (const [size, n] of Object.entries(point)) {
    assert.deepEqual(Array.from(bands[size].msl), full(n), size);
    assert.equal(bands[size].name, ctx.NAMES[size], `${size} name`);
  }
  assert.deepEqual(Array.from(FIXED), [1.7, 4.7]);
  assert.equal(ANCHORS.length, 4);
});
