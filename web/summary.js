// The client summary of the AI-MSL estimate: the same file in the Claude Code plugin
// (src/summary.cjs) and on the website (web/summary.js), so both show the same blocks,
// the same scores and the same words. It reads nothing and loads nothing; it turns
// figures into HTML or Markdown. Each tool fills in what it can measure; a figure it
// cannot measure is shown as not measured, never guessed.
//
// Input, d:
//   repo, ref, from, to          "owner/name", the line of history, the window (YYYY-MM-DD)
//   source                       one sentence on where the figures come from
//   profile: { code_files, test_files, directories, languages: [names],
//              frameworks: [names] or null,
//              complexity, coupling, ownership: {critical, high, medium, low} or null,
//              debt: {critical, high, total} or null, hotspots: {count, of} or null }
//   sizes: { S: {n, median}, M, L, XL }
//   team: { weeks, contributors, reviewers or null, days: {S, M, L, XL} or null, needs }
//   msl: { range: [lo, hi], full: [lo, hi], pct }
//   supervisors: [{ n, hours: [lo, hi], weeks: [lo, hi] }], doubling_cut, hours_per_day
//   full_range_where             where the full range per change is listed
//   missing                      what to say for a figure this tool cannot measure
(function (root) {
  "use strict";

  var SIZES = ["S", "M", "L", "XL"];

  // ---- Scores, 1 to 10. Working formulas, the same in both tools. ----
  var clamp = function (x) { return Math.max(1, Math.min(10, x)); };
  var share = function (c) { return c && (c.critical + c.high + c.medium + c.low) ? (c.critical + c.high) / (c.critical + c.high + c.medium + c.low) : null; };
  var total = function (c) { return c ? c.critical + c.high + c.medium + c.low : 0; };
  var avg = function (xs) { var v = xs.filter(function (x) { return x != null; }); return v.length === xs.length && v.length ? Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length) : null; };
  var r = function (x) { return x == null ? null : Math.round(x); };

  // Project complexity (10 = most complex): size from the number of code files on a log
  // scale (10 files 1, 100 files 4, 1,000 files 7, 10,000 files 10); code complexity and
  // coupling from the share of high and critical findings (10 at 30% for complexity, at
  // 60% for coupling, where high findings are more common).
  function complexity(p) {
    var size = p && p.code_files ? clamp(1 + 3 * Math.log10(Math.max(10, p.code_files) / 10)) : null;
    var cx = p && share(p.complexity) != null ? clamp(1 + 9 * Math.min(1, share(p.complexity) / 0.3)) : null;
    var cp = p && share(p.coupling) != null ? clamp(1 + 9 * Math.min(1, share(p.coupling) / 0.6)) : null;
    return { score: avg([size, cx, cp]), size: r(size), complexity: r(cx), coupling: r(cp) };
  }

  // Readiness for AI development (10 = most ready): fewer hotspots (0 at 30% of
  // directories), less high and critical debt (0 at 40% of findings), more tests (10 at
  // one test file per code file), clearer ownership (0 at 30% high and critical).
  function readiness(p) {
    var hot = p && p.hotspots && p.hotspots.of ? 10 - 9 * Math.min(1, p.hotspots.count / p.hotspots.of / 0.3) : null;
    var debt = p && p.debt && p.debt.total ? 10 - 9 * Math.min(1, (p.debt.critical + p.debt.high) / p.debt.total / 0.4) : null;
    var tests = p && p.code_files ? 1 + 9 * Math.min(1, p.test_files / p.code_files) : null;
    var own = p && p.ownership ? (total(p.ownership) ? 10 - 9 * Math.min(1, share(p.ownership) / 0.3) : 10) : null;
    return { score: avg([hot, debt, tests, own]), hotspots: r(hot), debt: r(debt), tests: r(tests), ownership: r(own) };
  }

  // Code files, test files, directories and languages from a list of tracked paths.
  // classify(path) gives code, test, other or skip; extOf(path) the extension.
  var LANG = { ".py": "Python", ".ts": "TypeScript", ".tsx": "TypeScript", ".js": "JavaScript", ".jsx": "JavaScript",
    ".go": "Go", ".java": "Java", ".cs": "C#", ".rb": "Ruby", ".php": "PHP", ".c": "C", ".h": "C", ".cc": "C++",
    ".cpp": "C++", ".hpp": "C++", ".scala": "Scala", ".kt": "Kotlin", ".rs": "Rust", ".sql": "SQL", ".swift": "Swift",
    ".m": "Objective-C", ".mm": "Objective-C", ".vue": "Vue", ".svelte": "Svelte" };
  function filesProfile(paths, classify, extOf) {
    var code = 0, test = 0, dirs = {}, langs = {};
    paths.forEach(function (p) {
      var k = classify(p), lang = LANG[extOf(p)];
      if (k === "code") { code++; langs[lang] = (langs[lang] || 0) + 1; }
      else if (k === "test" && lang) test++;
      else return;
      var i = p.lastIndexOf("/"); dirs[i > 0 ? p.slice(0, i) : "."] = 1;
    });
    var names = Object.keys(langs).filter(function (n) { return langs[n] / code >= 0.01; })
      .sort(function (a, b) { return langs[b] - langs[a] || (a < b ? -1 : 1); });
    return { code_files: code, test_files: test, directories: Object.keys(dirs).length, languages: names };
  }

  // "3 months" when the window is a whole number of months, else null.
  function months(from, to) {
    var days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 864e5 + 1, m = Math.round(days / 30.44);
    return m >= 1 && m <= 24 && Math.abs(days - m * 30.44) <= 4 ? m + (m === 1 ? " month" : " months") : null;
  }

  // ---- Words ----
  var fmt = function (x) { return x == null ? "n/a" : Math.round(x).toLocaleString("en-US"); };
  var range = function (a) { return fmt(a[0]) + " to " + fmt(a[1]); };
  var wk = function (w) { return w[0] === w[1] ? String(w[0]) : w[0] + " to " + w[1]; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var count = function (n, one, many) { return fmt(n) + " " + (n === 1 ? one : many); };

  function words(d) {
    var m = months(d.from, d.to), p = d.profile || {}, c = complexity(p), rd = readiness(p), t = d.team;
    var n = SIZES.reduce(function (a, s) { return a + d.sizes[s].n; }, 0);
    var miss = d.missing || "not measured";
    var debtLine = function (x, what) { return x ? fmt(x.critical + x.high) + " high or critical " + what + " findings out of " + fmt(total(x)) : miss; };
    return {
      m: m, n: n, c: c, rd: rd,
      title: "AI-MSL project estimate: " + d.repo,
      lede: (m ? "What your last " + m + " of changes would take" : "What the changes from " + d.from + " to " + d.to + " would take") +
        " with AI-MSL, next to what they took your team. Window " + d.from + " to " + d.to + ", line of history ",
      ledeEnd: ". " + d.source,
      changesIn: m ? "Changes in " + m : "Changes in the window",
      history: m ? "Project history, last " + m : "Project history in the window",
      bySize: m ? "Changes in the last " + m + ", by size" : "Changes in the window, by size",
      sizesLine: SIZES.map(function (s) { return s + " " + d.sizes[s].n; }).join(", "),
      teamLine: count(t.contributors, "contributor", "contributors") + (t.reviewers == null ? "" : ", " + count(t.reviewers, "reviewer", "reviewers")),
      dims: [
        ["Size", c.size, p.code_files ? count(p.code_files, "code file", "code files") + " and " + count(p.test_files, "test file", "test files") + " in " + count(p.directories, "directory", "directories") + ", " + count((p.languages || []).length, "language", "languages") + (p.languages && p.languages.length ? " (" + p.languages.join(", ") + ")" : "") : miss],
        ["Code complexity", c.complexity, debtLine(p.complexity, "complexity")],
        ["Coupling", c.coupling, debtLine(p.coupling, "coupling")],
      ],
      factors: [
        ["Hotspots", rd.hotspots != null, p.hotspots ? count(p.hotspots.count, "directory", "directories") + " with change risk above 70 of 100, out of " + fmt(p.hotspots.of) : miss],
        ["Technical debt", rd.debt != null, p.debt ? fmt(p.debt.critical) + " critical and " + fmt(p.debt.high) + " high findings out of " + fmt(p.debt.total) + " (complexity, coupling, ownership, duplication, size)" : miss],
        ["Tests", rd.tests != null, p.code_files ? count(p.test_files, "test file", "test files") + " among " + count(p.code_files, "code file", "code files") : miss],
        ["Ownership", rd.ownership != null, p.ownership ? fmt(p.ownership.critical + p.ownership.high) + " high or critical and " + fmt(p.ownership.medium) + " medium ownership findings out of " + fmt(total(p.ownership)) : miss],
        ["Dependencies", false, p.frameworks ? ((p.languages || [])[0] ? p.languages[0] + " stack" : "stack") + (p.frameworks.length ? " (" + p.frameworks.join(", ") + ")" : ", no main framework detected") + "; end of life versions not checked, not scored" : miss],
      ],
      notes: [
        "We cannot see the time your team spent before the first pull request (planning, discussion with a product manager, working out the task). Time from pull request to acceptance is therefore a lower bound of your team's time.",
        "The estimate treats every change as one of the first changes MSL makes in this project. MSL tunes itself to the project after every change, so later changes take less effort.",
        "Range: the midpoint of each change's calibrated range, plus or minus " + Math.round(d.msl.pct * 100) + "%. The full calibrated range, " + range(d.msl.full) + " hours, is in " + d.full_range_where + ".",
        "Sizes follow the estimator's measured bands, renamed S to XL.",
        "Supervisor rows: one supervisor equals the MSL estimate in section 5, and each doubling of supervisors cuts the time by " + Math.round(d.doubling_cut * 100) + "%. The " + Math.round(d.doubling_cut * 100) + "% is our working assumption; it is not measured yet.",
        "Complexity and readiness, 1 to 10, use our working formulas over the measured findings; they are not calibrated yet.",
      ],
      weeksNote: "Calendar weeks assume " + d.hours_per_day + " hours a day, 5 days a week. Adding supervisors does not scale linearly.",
    };
  }

  // ---- HTML (the layout of the agreed report format) ----
  var B = { M: '<span class="b m">Measured</span>', E: '<span class="b e">Estimated</span>' };
  function scoreKpi(label, s, sub) {
    return '<div class="kpi"><div class="label">' + label + '</div><div class="value">' + (s == null ? "n/a" : s + '<span class="of"> / 10</span>') + "</div>" +
      (s == null ? "" : '<div class="bar"><i style="width:' + s * 10 + '%"></i></div>') + '<div class="sub">' + sub + "</div>" +
      (s == null ? "" : '<div class="sub">' + B.E + "</div>") + "</div>";
  }
  function html(d) {
    var w = words(d), t = d.team, s8 = d.supervisors[d.supervisors.length - 1], top = d.supervisors[0];
    var tr = function (cells, cls) { return "<tr" + (cls ? ' class="' + cls + '"' : "") + ">" + cells.map(function (c) { return "<td" + (c[1] ? ' class="' + c[1] + '"' : "") + ">" + c[0] + "</td>"; }).join("") + "</tr>"; };
    var pct = function (x, of) { return of ? Math.max(1, Math.round(x / of * 100)) : 0; };
    var miss = function (x) { return '<span class="muted">' + esc(x) + "</span>"; };
    var o = [];
    o.push('<div class="mslsum">');
    o.push("<h1>" + esc(w.title) + "</h1>");
    o.push('<p class="lede">' + esc(w.lede) + "<code>" + esc(d.ref) + "</code>" + esc(w.ledeEnd) + "</p>");
    o.push('<div class="note"><b>Basis.</b> Every figure carries its basis: ' + B.M + " counted from git or GitHub, " + B.E + " calculated by the estimator. A figure this tool cannot measure says so.</div>");
    o.push('<div class="kpis six">');
    o.push(scoreKpi("Project complexity", w.c.score, "size, code complexity, coupling"));
    o.push(scoreKpi("Readiness for AI development", w.rd.score, "hotspots, debt, tests, ownership"));
    o.push('<div class="kpi"><div class="label">' + esc(w.changesIn) + '</div><div class="value">' + fmt(w.n) + '</div><div class="sub">' + w.sizesLine + '</div><div class="sub">' + B.M + "</div></div>");
    o.push('<div class="kpi"><div class="label">Your team</div><div class="value">' + (t.weeks == null ? "n/a" : t.weeks + " weeks") + '</div><div class="sub">' + w.teamLine + '</div><div class="sub">' + B.M + "</div></div>");
    o.push('<div class="kpi hl"><div class="label">With MSL</div><div class="value">' + range(d.msl.range) + ' h</div><div class="sub">MSL time plus supervisor time</div><div class="sub">' + B.E + "</div></div>");
    o.push('<div class="kpi hl"><div class="label">With ' + s8.n + ' MSL supervisors</div><div class="value">' + wk(s8.weeks) + ' weeks</div><div class="sub">' + range(s8.hours) + ' hours</div><div class="sub">' + B.E + "</div></div>");
    o.push("</div>");

    o.push("<h2>1. Project complexity</h2>", '<div class="card">');
    o.push('<div class="score"><span class="big">' + (w.c.score == null ? "n/a" : w.c.score) + '</span><span class="of">' + (w.c.score == null ? "" : "/ 10") + "</span>" + (w.c.score == null ? "" : B.E) + "</div>");
    o.push('<div class="tablewrap"><table><tr><th>Dimension</th><th>Score</th><th>Based on</th><th>Basis (data, score)</th></tr>');
    w.dims.forEach(function (x) { o.push(tr([[x[0]], [x[1] == null ? "n/a" : x[1] + " / 10", "num"], [x[1] == null ? miss(x[2]) : esc(x[2])], [x[1] == null ? "" : B.M + " " + B.E]])); });
    o.push("</table></div>", '<p class="cta">For more detail, run our Optimization Discovery.</p>', "</div>");

    o.push("<h2>2. Readiness for AI development</h2>", '<div class="card">');
    o.push('<div class="score"><span class="big">' + (w.rd.score == null ? "n/a" : w.rd.score) + '</span><span class="of">' + (w.rd.score == null ? "" : "/ 10") + "</span>" + (w.rd.score == null ? "" : B.E) + "</div>");
    o.push('<div class="tablewrap"><table><tr><th>Factor</th><th>Finding</th><th>Basis</th></tr>');
    w.factors.forEach(function (x) { var measured = x[2] !== (d.missing || "not measured"); o.push(tr([[x[0]], [measured ? esc(x[2]) : miss(x[2])], [measured ? B.M : ""]])); });
    o.push("</table></div>", '<p class="cta">Check more in our optimization assessment.</p>', "</div>");

    o.push("<h2>3. " + esc(w.history) + "</h2>", '<div class="kpis three">');
    o.push('<div class="kpi"><div class="label">Contributors</div><div class="value">' + fmt(t.contributors) + '</div><div class="sub">authors of the changes, bots left out</div><div class="sub">' + B.M + "</div></div>");
    o.push('<div class="kpi"><div class="label">Reviewers</div><div class="value">' + (t.reviewers == null ? "n/a" : fmt(t.reviewers)) + '</div><div class="sub">' + (t.reviewers == null ? esc(t.needs) : B.M) + "</div></div>");
    o.push('<div class="kpi"><div class="label">Changes merged</div><div class="value">' + fmt(w.n) + '</div><div class="sub">' + B.M + "</div></div>");
    o.push("</div>", '<div class="card"><div class="tablewrap"><table><tr><th>Size</th><th>Changes</th><th>Average time from pull request to acceptance</th><th>Basis</th></tr>');
    SIZES.forEach(function (s, i) { var x = t.days ? t.days[s] : null; o.push(tr([['<span class="pill">' + s + "</span>"], [fmt(d.sizes[s].n), "num"], [x == null ? (t.days || i ? "" : miss(t.needs)) : x.toFixed(1) + " days", x == null ? "" : "num"], [x == null ? "" : B.M]])); });
    o.push("</table></div></div>");

    o.push("<h2>4. " + esc(w.bySize) + "</h2>", '<div class="card">');
    o.push('<div class="stack" aria-hidden="true">' + SIZES.map(function (s, i) { var p = w.n ? d.sizes[s].n / w.n * 100 : 0; return p ? '<i class="' + ["s", "mm", "l", "xl"][i] + '" style="width:' + p.toFixed(1) + '%">' + (p >= 5 ? s : "") + "</i>" : ""; }).join("") + "</div>");
    o.push('<div class="tablewrap"><table><tr><th>Size</th><th>Changes</th><th>Median code lines</th><th>Basis</th></tr>');
    SIZES.forEach(function (s) { o.push(tr([['<span class="pill">' + s + "</span>"], [fmt(d.sizes[s].n), "num"], [d.sizes[s].median == null ? "" : fmt(d.sizes[s].median), "num"], [B.M]])); });
    o.push(tr([["Total"], [fmt(w.n), "num"], [""], [""]], "total"), "</table></div></div>");

    o.push("<h2>5. MSL estimate</h2>", '<div class="card hero"><p>If those changes were developed with MSL, that would take</p>');
    o.push('<div class="range">' + range(d.msl.range) + ' hours</div><p class="muted">MSL time plus supervisor time. ' + B.E + "</p></div>");

    o.push("<h2>6. MSL supervisors</h2>", '<div class="card"><div class="tablewrap"><table><tr><th>MSL supervisors</th><th>Hours</th><th>Calendar weeks</th><th></th><th>Basis</th></tr>');
    d.supervisors.forEach(function (x, i) { o.push(tr([[String(x.n), "num"], [range(x.hours), "num"], [wk(x.weeks), "num"], ['<i style="width:' + pct(x.weeks[1], top.weeks[1]) + '%"></i>', "barcell"], [B.E]], i === d.supervisors.length - 1 ? "best" : "")); });
    o.push(tr([["Your team"], [""], [t.weeks == null ? "n/a" : String(t.weeks), "num"], [t.weeks == null ? "" : '<i class="team" style="width:' + pct(t.weeks, top.weeks[1]) + '%"></i>', "barcell"], [B.M]], "ref"));
    o.push('</table></div><p class="muted">' + esc(w.weeksNote) + "</p></div>");

    o.push("<h2>7. Notes</h2>", '<div class="card"><ul>' + w.notes.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></div>");
    o.push("</div>");
    return o.join("\n");
  }

  // ---- Markdown, the same blocks ----
  function md(d) {
    var w = words(d), t = d.team, s8 = d.supervisors[d.supervisors.length - 1];
    var sc = function (s) { return s == null ? "n/a" : "**" + s + " / 10**"; };
    var L = [];
    L.push("# " + w.title, "", w.lede + "`" + d.ref + "`" + w.ledeEnd, "",
      "> **Basis.** Every figure carries its basis: **Measured**, counted from git or GitHub; **Estimated**, calculated by the estimator. A figure this tool cannot measure says so.", "",
      "| | Value | Detail | Basis |", "|---|---|---|---|",
      "| Project complexity | " + sc(w.c.score) + " | size, code complexity, coupling | " + (w.c.score == null ? "" : "Estimated") + " |",
      "| Readiness for AI development | " + sc(w.rd.score) + " | hotspots, debt, tests, ownership | " + (w.rd.score == null ? "" : "Estimated") + " |",
      "| " + w.changesIn + " | **" + fmt(w.n) + "** | " + w.sizesLine + " | Measured |",
      "| Your team | **" + (t.weeks == null ? "n/a" : t.weeks + " weeks") + "** | " + w.teamLine + " | Measured |",
      "| With MSL | **" + range(d.msl.range) + " h** | MSL time plus supervisor time | Estimated |",
      "| With " + s8.n + " MSL supervisors | **" + wk(s8.weeks) + " weeks** | " + range(s8.hours) + " hours | Estimated |", "",
      "## 1. Project complexity", "", w.c.score == null ? "**n/a**" : "**" + w.c.score + " / 10** (Estimated)", "",
      "| Dimension | Score | Based on | Basis (data, score) |", "|---|---|---|---|");
    w.dims.forEach(function (x) { L.push("| " + x[0] + " | " + (x[1] == null ? "n/a" : x[1] + " / 10") + " | " + x[2] + " | " + (x[1] == null ? "" : "Measured, Estimated") + " |"); });
    L.push("", "For more detail, run our Optimization Discovery.", "", "## 2. Readiness for AI development", "", w.rd.score == null ? "**n/a**" : "**" + w.rd.score + " / 10** (Estimated)", "",
      "| Factor | Finding | Basis |", "|---|---|---|");
    w.factors.forEach(function (x) { L.push("| " + x[0] + " | " + x[2] + " | " + (x[2] !== (d.missing || "not measured") ? "Measured" : "") + " |"); });
    L.push("", "Check more in our optimization assessment.", "", "## 3. " + w.history, "", "| | Value | Basis |", "|---|---|---|",
      "| Contributors (authors of the changes, bots left out) | " + fmt(t.contributors) + " | Measured |",
      "| Reviewers | " + (t.reviewers == null ? t.needs : fmt(t.reviewers)) + " | " + (t.reviewers == null ? "" : "Measured") + " |",
      "| Changes merged | " + fmt(w.n) + " | Measured |", "",
      "| Size | Changes | Average time from pull request to acceptance | Basis |", "|---|---|---|---|");
    SIZES.forEach(function (s, i) { var x = t.days ? t.days[s] : null; L.push("| " + s + " | " + fmt(d.sizes[s].n) + " | " + (x == null ? (t.days || i ? "" : t.needs) : x.toFixed(1) + " days") + " | " + (x == null ? "" : "Measured") + " |"); });
    L.push("", "## 4. " + w.bySize, "", "| Size | Changes | Median code lines | Basis |", "|---|---|---|---|");
    SIZES.forEach(function (s) { L.push("| " + s + " | " + fmt(d.sizes[s].n) + " | " + (d.sizes[s].median == null ? "" : fmt(d.sizes[s].median)) + " | Measured |"); });
    L.push("| **Total** | **" + fmt(w.n) + "** | | |", "", "## 5. MSL estimate", "", "If those changes were developed with MSL, that would take", "",
      "**" + range(d.msl.range) + " hours**", "", "MSL time plus supervisor time. (Estimated)", "", "## 6. MSL supervisors", "",
      "| MSL supervisors | Hours | Calendar weeks | Basis |", "|---|---|---|---|");
    d.supervisors.forEach(function (x) { L.push("| " + x.n + " | " + range(x.hours) + " | " + wk(x.weeks) + " | Estimated |"); });
    L.push("| Your team | | " + (t.weeks == null ? "n/a" : t.weeks) + " | Measured |", "", w.weeksNote, "", "## 7. Notes", "");
    w.notes.forEach(function (x) { L.push("- " + x); });
    return L.join("\n") + "\n";
  }

  var CSS = [
    ".mslsum{--bg:#fafafa;--surface:#ffffff;--surface-2:#f5f5f5;--ink:#171717;--muted:#525252;--line:#e5e5e5;--navy:#0c2340;--accent:#c2410c;--accent-soft:#fff7ed;--accent-soft-line:#fed7aa;--shadow:0 1px 2px rgba(3,19,40,.05),0 6px 20px rgba(3,19,40,.06);color:var(--ink)}",
    "@media (prefers-color-scheme: dark){:root:not([data-theme=\"light\"]) .mslsum{--bg:#031328;--surface:#0c2340;--surface-2:#163456;--ink:#ffffff;--muted:#94a3b8;--line:#163456;--navy:#ffffff;--accent:#ff9900;--accent-soft:#163456;--accent-soft-line:#3d6a90;--shadow:0 1px 2px rgba(0,0,0,.3),0 8px 26px rgba(0,0,0,.35)}}",
    ".mslsum h1{font-size:clamp(22px,4.5vw,30px);line-height:1.2;margin:0 0 10px;color:var(--navy)}",
    ".mslsum .lede{color:var(--muted);margin:0 0 22px;max-width:70ch}",
    ".mslsum h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:34px 0 12px}",
    ".mslsum .card{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin:12px 0;box-shadow:var(--shadow)}",
    ".mslsum .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:12px 0}",
    ".mslsum .kpis.six{grid-template-columns:repeat(3,minmax(0,1fr))}",
    "@media (max-width:760px){.mslsum .kpis.six{grid-template-columns:1fr 1fr}}",
    ".mslsum .kpis.three{grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}",
    ".mslsum .kpi{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px 16px;box-shadow:var(--shadow)}",
    ".mslsum .kpi.hl{border-color:var(--accent-soft-line);background:var(--accent-soft)}",
    ".mslsum .kpi .label{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.04em;font-weight:600}",
    ".mslsum .kpi .value{font-family:ui-monospace,SFMono-Regular,Consolas,Menlo,monospace;font-size:21px;font-weight:600;color:var(--navy);margin-top:4px}",
    ".mslsum .kpi .sub{color:var(--muted);font-size:13px}.mslsum .kpi .sub+.sub{margin-top:4px}",
    ".mslsum .of{color:var(--muted);font-size:14px;font-weight:500}",
    ".mslsum .bar{height:6px;background:var(--surface-2);border-radius:99px;margin:8px 0 4px;overflow:hidden}.mslsum .bar i{display:block;height:100%;background:var(--accent);border-radius:99px}",
    ".mslsum .tablewrap{overflow-x:auto}.mslsum table{border-collapse:collapse;width:100%;font-size:14px}",
    ".mslsum th,.mslsum td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}",
    ".mslsum th{color:var(--muted);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.04em}",
    ".mslsum tr:last-child td{border-bottom:0}",
    ".mslsum .num{font-family:ui-monospace,SFMono-Regular,Consolas,Menlo,monospace;font-variant-numeric:tabular-nums;white-space:nowrap}",
    ".mslsum code{font-family:ui-monospace,SFMono-Regular,Consolas,Menlo,monospace;font-size:.9em;background:var(--surface-2);padding:1px 5px;border-radius:5px}",
    ".mslsum .pill{display:inline-block;font-family:ui-monospace,monospace;font-size:12px;font-weight:600;padding:1px 8px;border-radius:999px;background:var(--accent-soft);border:1px solid var(--accent-soft-line);color:var(--accent)}",
    ".mslsum .muted{color:var(--muted);font-size:13.5px}.mslsum ul{padding-left:22px;margin:4px 0}",
    ".mslsum .note{background:var(--surface-2);border:1px dashed var(--line);border-radius:10px;padding:10px 14px;margin:0 0 18px;font-size:13.5px;color:var(--muted)}",
    ".mslsum .b{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.03em;padding:1px 7px;border-radius:6px;white-space:nowrap}",
    ".mslsum .b.m{background:#ecfdf5;color:#047857;border:1px solid #a7f3d0}.mslsum .b.e{background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe}",
    "@media (prefers-color-scheme: dark){:root:not([data-theme=\"light\"]) .mslsum .b.m{background:#064e3b;color:#a7f3d0;border-color:#047857}:root:not([data-theme=\"light\"]) .mslsum .b.e{background:#1e3a8a;color:#bfdbfe;border-color:#1d4ed8}}",
    ".mslsum .score{display:flex;align-items:baseline;gap:8px;margin:2px 0 10px}.mslsum .score .big{font-size:40px;font-weight:700;color:var(--navy);line-height:1}.mslsum .score .b{margin-left:6px}",
    ".mslsum .cta{margin:12px 0 2px;font-size:14px}",
    ".mslsum .stack{display:flex;height:22px;border-radius:8px;overflow:hidden;margin:4px 0 12px;font-size:11px;font-weight:700;color:#fff}",
    ".mslsum .stack i{display:flex;align-items:center;justify-content:center;font-style:normal}",
    ".mslsum .stack .s{background:#fdba74;color:#7c2d12}.mslsum .stack .mm{background:#fb923c}.mslsum .stack .l{background:#ea580c}.mslsum .stack .xl{background:#9a3412}",
    ".mslsum tr.total td{font-weight:700}",
    ".mslsum .hero{text-align:center;padding:26px 18px}.mslsum .hero p{margin:0}",
    ".mslsum .hero .range{font-size:clamp(28px,6vw,42px);font-weight:700;color:var(--accent);margin:6px 0 8px;font-family:ui-monospace,SFMono-Regular,Consolas,Menlo,monospace}",
    ".mslsum .barcell{width:28%}.mslsum .barcell i{display:block;height:10px;border-radius:99px;background:var(--accent)}.mslsum .barcell i.team{background:var(--muted)}",
    ".mslsum tr.best td{background:var(--accent-soft)}.mslsum tr.ref td{color:var(--muted);border-top:2px solid var(--line)}",
  ].join("\n");

  var api = { html: html, md: md, css: CSS, complexity: complexity, readiness: readiness, filesProfile: filesProfile, months: months };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MSLSummary = api;
})(this);
