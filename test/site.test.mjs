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
vm.runInContext(between(report, "var FIXED", "// ---- tiny DOM helpers"), ctx);
vm.runInContext(between(report, "// A change is one commit on the main line", "// Safety ceiling"), ctx);
vm.runInContext(between(report, "function parseRepo", "function gh("), ctx);
vm.runInContext(between(report, "function periodDates", "// ---- public / private"), ctx);
vm.runInContext(between(report, "// ---- Partial or failed read", "function showFailure"), ctx);
vm.runInContext("var GQL_CAP=2000; function escapeHtml(s){return s;}", ctx);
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
  assert.deepEqual([0, 29, 30, 149, 150, 999, 1000].map(tshirt), ["S", "S", "M", "M", "L", "L", "XL"]);
});

test("periods are the last 1, 3 and 6 months up to today", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  assert.deepEqual(Array.from(ctx.periodDates(1, now)), ["2026-11-04", "2026-12-04"]);
  assert.deepEqual(Array.from(ctx.periodDates(3, now)), ["2026-09-04", "2026-12-04"]);
  assert.deepEqual(Array.from(ctx.periodDates(6, now)), ["2026-06-04", "2026-12-04"]);
  assert.deepEqual(Array.from(ctx.periodDates(3, new Date("2026-05-31T00:00:00Z"))), ["2026-02-28", "2026-05-31"]);
  assert.deepEqual([...report.matchAll(/data-months="(\d+)"/g)].map((m) => m[1]), ["1", "3", "6"]);
});

test("a partial or failed read gives no hours", () => {
  const fin = between(report, "function finish(", "function partialFailure");
  assert.match(fin, /if\(partial \|\| rows\.length<total\)\{ showFailure\(/);
  assert.ok(fin.indexOf("showFailure(") < fin.indexOf("runHours("), "failure is checked before any hours are computed");
  assert.doesNotMatch(fin, /Partial:/);
  assert.match(report, /\}\)\.catch\(function\(err\)\{\s*if\(err==="done"\)[^\n]*\n\s*showFailure\(errorFailure\(/);
  const show = between(report, "function showFailure", "function card(");
  assert.match(show, /lastRows=\[\]; \$\("report"\)\.hidden=true;/);
  assert.match(show, /How to add a read-only GitHub token/);
});

test("failure messages name what went wrong", () => {
  assert.match(ctx.partialFailure(30, 120, true, false).title, /without a token is used up/);
  assert.match(ctx.partialFailure(0, 120, false, false).title, /120 changes: too many to read without a token/);
  assert.match(ctx.partialFailure(2000, 2500, false, true).title, /more than 2,000/);
  assert.match(ctx.errorFailure({ status: 404 }, false).title, /not found/);
  assert.match(ctx.errorFailure({ status: 401 }, true).title, /did not accept the token/);
  assert.match(ctx.errorFailure({ name: "TypeError" }, false).title, /Could not reach GitHub/);
});

test("no run-it-yourself link in this tool", () => {
  assert.doesNotMatch(report, /TOOL_URL|run it yourself/i);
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
  const point = { S: 15, M: 67, L: 387, XL: 2000 };
  for (const [size, n] of Object.entries(point)) {
    assert.deepEqual(Array.from(bands[size].msl), full(n), size);
    assert.equal(bands[size].name, ctx.NAMES[size], `${size} name`);
  }
  assert.deepEqual(Array.from(FIXED), [1.7, 4.7]);
  assert.equal(ANCHORS.length, 4);
});

test("narrow range: per-PR geometric midpoints summed, plus or minus 9%, under 20% wide", () => {
  const rows = [15, 67, 387, 2000].map((loc) => ({ loc }));
  const mid = [15, 67, 387, 2000].reduce((a, n) => { const h = full(n); return a + Math.sqrt(h[0] * h[1]); }, 0);
  const r = ctx.narrowRange(rows);
  assert.equal(r.mid, Math.round(mid));
  assert.deepEqual(Array.from(r.range), [Math.round(mid * 0.91), Math.round(mid * 1.09)]);
  const wide = ctx.narrowRange(Array.from({ length: 400 }, (_, i) => ({ loc: 5 + i * 7 })));
  assert.ok((wide.range[1] - wide.range[0]) / wide.range[0] <= 0.2);
});

test("supervisors: 45% less per doubling, weeks at 40 hours", () => {
  const t = ctx.supervisorTable([1476, 1768]);
  assert.deepEqual(Array.from(t, (r) => r.n), [1, 2, 4, 8]);
  assert.deepEqual(Array.from(t, (r) => Array.from(r.hours)), [[1476, 1768], [812, 972], [446, 535], [246, 294]]);
  assert.deepEqual(Array.from(t, (r) => Array.from(r.weeks)), [[37, 44], [20, 24], [11, 13], [6, 7]]);
  assert.equal(ctx.weeksBetween("2026-09-04", "2026-12-04"), 13);
  assert.equal(ctx.weeksBetween("2026-09-07", "2026-12-06"), 13);
  assert.deepEqual(Array.from(ctx.supervisorTable([45, 53])[3].weeks), [0.2, 0.2], "under a week: one decimal, not 0");
});

test("team history: people only, reviewers only when read, days to acceptance by size", () => {
  const pr = (loc, people, reviewers, created, merged) => ({ loc, people, reviewers, created, merged });
  const rows = [
    pr(10, [["ann@corp.com", "Ann"]], ["bob", "Cy"], "2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"),
    pr(20, [["1+ann@users.noreply.github.com", "Ann"], ["49699333+dependabot[bot]@users.noreply.github.com", "dependabot[bot]"]], ["bob"], "2026-11-01T00:00:00Z", "2026-11-04T00:00:00Z"),
    pr(500, [["bob@corp.com", "bob"]], [], "2026-11-01T00:00:00Z", "2026-11-01T12:00:00Z"),
  ];
  const t = ctx.teamHistory(rows);
  assert.equal(t.contributors, 2);
  assert.equal(t.reviewers, 2);
  assert.equal(t.avgDaysToAcceptance.S, 2);
  assert.equal(t.avgDaysToAcceptance.L, 0.5);
  assert.equal(t.avgDaysToAcceptance.XL, null);
  rows[2].reviewers = null;
  assert.equal(ctx.teamHistory(rows).reviewers, 2, "a commit with no pull request does not hide the reviewers of the rest");
  rows.forEach((r) => { r.reviewers = null; });
  assert.equal(ctx.teamHistory(rows).reviewers, null, "reviews not read on the no-token path");
});

test("bots are not people", () => {
  assert.equal(ctx.person({ login: "dependabot", __typename: "Bot" }), null);
  assert.equal(ctx.person({ login: "renovate[bot]" }), null);
  assert.equal(ctx.person({ login: "ann", __typename: "User" }), "ann");
  const n = { reviews: { nodes: [{ author: { login: "bob" } }, { author: { login: "bob" } }, { author: { login: "coderabbitai", __typename: "Bot" } }] } };
  assert.deepEqual(Array.from(ctx.reviewersOf(n)), ["bob"]);
});

test("the report leads with the client summary and reads what it needs", () => {
  const order = ['id="summary"', 'id="tasks"', '<script src="summary.js">'];
  const at = order.map((s) => report.indexOf(s));
  assert.ok(at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), `order ${at}`);
  assert.match(report, /associatedPullRequests\(first:1\)\{ nodes\{ number title url createdAt mergedAt author\{ login __typename \} reviews\(first:50\)/);
  assert.match(report, /var OUTLOOK = \{ RANGE_PCT:0\.09, DOUBLING_CUT:0\.45, HOURS_PER_WEEK:40/);
});

// The same cases are checked by the Claude Code plugin against its rules (test/parity/shared-cases.json there).
test("shared cases with the plugin: classes, sizes and hours", () => {
  const cases = JSON.parse(read("test/shared-cases.json"));
  for (const [p, klass] of Object.entries(cases.classify)) assert.equal(ctx.classify(p), klass, p);
  for (const c of cases.hours) {
    const r = runHours(c.code_lines);
    assert.equal(tshirt(c.code_lines), c.size, `${c.code_lines} lines`);
    assert.deepEqual(Array.from(r.h), c.full_run_h, `${c.code_lines} lines`);
    assert.equal(r.outside, c.outside, `${c.code_lines} lines`);
  }
});

test("lines by class; changes without code or tests are not counted", () => {
  const c = ctx.lineCounts([{ path: "src/a.ts", additions: 40 }, { path: "src/a.test.ts", additions: 30 },
    { path: "package-lock.json", additions: 900 }, { path: "README.md", additions: 5 }]);
  assert.deepEqual({ ...c }, { code: 40, test: 30, other: 5, skip: 900, all: 975 });
  const fin = between(report, "function finish(", "function partialFailure");
  assert.match(fin, /rows=rows\.filter\(function\(r\)\{ return r\.loc>0 \|\| r\.testLoc>0; \}\);/);
});

// The same unit as the plugin: commits on the first-parent line of the default branch, by commit date in UTC.
test("main line: first-parent commits in the period, merged branches not walked", () => {
  const c = (sha, date, ...parents) => ({ sha, date, parents });
  const list = [
    c("m3", "2026-12-07T01:00:00Z", "m2"),              // after the period
    c("m2", "2026-12-06T23:00:00Z", "m1", "f2"),        // a merge commit: counted once
    c("f2", "2026-12-05T00:00:00Z", "f1"),              // on the merged branch: not walked
    c("m1", "2026-11-01T00:00:00+05:00", "m0"),
    c("f1", "2026-11-02T00:00:00Z", "m0"),
    c("m0", "2026-09-06T23:59:59Z", "root"),            // before the period
  ];
  assert.deepEqual(Array.from(ctx.firstParentChain(list, "2026-09-07", "2026-12-06"), (x) => x.sha), ["m2", "m1"]);
  assert.equal(ctx.prNumber("fix: keep column names (#3451)\n\nbody"), 3451);
  assert.equal(ctx.prNumber("Merge pull request #12 from a/b"), 12);
  assert.equal(ctx.prNumber("chore: bump"), null);
});

test("contributors: the plugin's rule", () => {
  assert.equal(ctx.countPeople([
    ["ann@corp.com", "Ann Lee"], ["123+annlee@users.noreply.github.com", "Ann Lee"],
    ["bob@corp.com", "bob"], ["456+bob@users.noreply.github.com", "Robert"],
    ["49699333+dependabot[bot]@users.noreply.github.com", "dependabot[bot]"],
    ["41898282+github-actions[bot]@users.noreply.github.com", "github-actions[bot]"],
    ["cy@corp.com", "Cy"],
  ]), 3);
});

// web/summary.js is the same file as src/summary.cjs in the Claude Code plugin; both
// render these cases to exactly this HTML and Markdown (test/parity/summary-cases.json there).
test("shared summary cases: the same blocks, scores and words as the plugin", () => {
  const sctx = {}; vm.createContext(sctx);
  vm.runInContext(read("web/summary.js"), sctx);
  const S = sctx.MSLSummary;
  const all = JSON.parse(read("test/summary-cases.json"));
  for (const [k, d] of Object.entries(all.cases)) {
    assert.equal(S.html(d), all.expected[k].html, `${k} html`);
    assert.equal(S.md(d), all.expected[k].md, `${k} md`);
    assert.deepEqual({ ...S.complexity(d.profile) }, all.expected[k].complexity, `${k} complexity`);
    assert.deepEqual({ ...S.readiness(d.profile) }, all.expected[k].readiness, `${k} readiness`);
  }
});

test("the file list gives the profile the plugin reads from git", () => {
  const sctx = {}; vm.createContext(sctx);
  vm.runInContext(read("web/summary.js"), sctx);
  const p = sctx.MSLSummary.filesProfile(["src/a.ts", "src/b.tsx", "src/a.test.ts", "test/fixtures/x.json", "package-lock.json", "README.md", "lib/c.py"], ctx.classify, ctx.extOf);
  assert.deepEqual({ ...p, languages: Array.from(p.languages) }, { code_files: 3, test_files: 1, directories: 2, languages: ["TypeScript", "Python"] });
});

test("the report offers report.md, report.html and report.pdf, and shows the cost at Pro Plan pricing, not the rate", () => {
  for (const id of ["dlMd", "dlHtml", "dlPdf", "export"]) assert.match(report, new RegExp(`id="${id}"`), id);
  assert.match(report, /RATE_USD:40\b/);
  assert.match(report, /cost: est\.range\.map\(function\(h\)\{ return h\*OUTLOOK\.RATE_USD; \}\)/);
  const sctx = {};
  vm.createContext(sctx);
  vm.runInContext(read("web/summary.js"), sctx);
  // A shared case with the cost the page adds: the hours range times the rate.
  const d = JSON.parse(read("test/summary-cases.json")).cases.plugin;
  d.msl.cost = d.msl.range.map((h) => h * 40);
  const html = sctx.MSLSummary.html(d), md = sctx.MSLSummary.md(d);
  assert.match(html + md, /at Pro Plan pricing/);
  assert.match(md, /## \d+\. What AI-MSL targets/);
  assert.doesNotMatch(html + md, /an hour|\$40\b/);
});

// report.html and report.pdf: the plugin's report template (web/report-template.html,
// the same file as plugin/src/report-template.html) with the site's report.md in it.
test("the site's report.md lays out in the plugin's report template, without the code-health parts", () => {
  const sctx = { escapeHtml: (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]) };
  vm.createContext(sctx);
  vm.runInContext(read("web/summary.js"), sctx);
  vm.runInContext(between(report, "function fmtH", "var templateText"), sctx);
  const d = JSON.parse(read("test/summary-cases.json")).cases.plugin;
  d.repo = "acme/widgets";
  d.sizes = { S: { n: 2, median: 5 }, M: { n: 1, median: 40 }, L: { n: 0, median: null }, XL: { n: 0, median: null } };
  d.team.contributors = 2;
  d.msl.cost = d.msl.range.map((h) => h * 40);
  const rows = [
    { sha: "a".repeat(40), size: "S", outside: false, hours: [1.9, 5.5], title: "fix: one | two" },
    { sha: "b".repeat(40), size: "S", outside: false, hours: [1.9, 5.6], title: "feat: three" },
    { sha: "c".repeat(40), size: "M", outside: false, hours: [2.1, 6.4], title: "fix: four" },
  ];
  const md = sctx.reportMarkdown(d, rows, "main", [5.9, 17.5]);
  assert.match(md, /^Line of history: main \(first-parent commits\)\.$/m);
  assert.doesNotMatch(md, /^## Code health/m);
  const page = sctx.templatePage(read("web/report-template.html"), md, sctx.REPORT_FOOTER);
  assert.match(page, /<title>widgets: Delivery Estimates with AI-MSL<\/title>/);
  // No report.pdf file next to a page made in the browser: the page keeps "Print / PDF".
  assert.doesNotMatch(page, /"pdf":true/);
  assert.match(page, /<button id=pdfButton hidden /);
  assert.doesNotMatch(page, /[^\x00-\x7f]/, "ASCII only, as the plugin writes it");
  // Run the page's own script on a stand-in document, as the plugin's tests do.
  const code = page.match(/<script>([\s\S]*?)<\/script>/g).pop().slice(8, -9);
  const data = page.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1];
  const els = {};
  const el = (id) => (els[id] ||= { id, value: "", selectedIndex: 0, textContent: id === "data" ? data : "", innerHTML: "" });
  vm.runInNewContext(code, { document: { getElementById: el } });
  const out = els.report.innerHTML;
  assert.equal(els.error.textContent, "");
  for (const s of ["widgets: Delivery Estimates with AI-MSL", "Calendar time with AI-MSL supervisors", "Business Case", "What the team shipped", "Evidence appendix", "<th>Hours</th>", "Made in your browser"]) assert.ok(out.includes(s), s);
  for (const s of ["Analysis confidence", "Where the risk sits", "code-health adjustment", "<th>Debt</th>"]) assert.ok(!out.includes(s), s);
  assert.doesNotMatch(out, /an hour|\$40\b/);
});
