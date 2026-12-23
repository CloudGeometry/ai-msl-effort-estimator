# AI-MSL Effort Estimator

A small website that runs on your own computer. Paste a link to a GitHub repository and pick a period (the last 1, 3 or 6 months): it reads the changes that landed on the main branch in that period from GitHub, with their pull requests, and estimates how long each one would take as a clean AI-MSL run, with a total for the period.

- `web/report.html`: the repository report. A summary in the client's terms (changes by size, the team, one MSL estimate range, MSL supervisors), the team's history in the period, a table of every change with its size, lines and hours, a CSV export, and the report as report.md, report.html and report.pdf.
- `web/calculator.html`: pick a change size and see the AI-MSL run time next to how long a human team took on changes of that size. Needs no GitHub access.

There is no AI model in the calculation and nothing to configure: no API key and no environment variables. The page does plain arithmetic on hours measured on finished AI-MSL runs. "AI-MSL" in the name is what is estimated, not what does the estimating.

## Run it

You need git, Python 3 or Node.js, and a web browser.

```
git clone https://github.com/CloudGeometry/ai-msl-effort-estimator.git
cd ai-msl-effort-estimator
python -m http.server 8000        # or: npx serve -l 8000
```

Open http://localhost:8000/. The home page opens the report. Keep the terminal open while you use the site; `Ctrl+C` stops it.

## The form

| Field | What to enter |
|---|---|
| GitHub repository link | For example `https://github.com/hyperdxio/hyperdx` |
| Period | The last 1, 3 or 6 months up to today (default 1 month); the changes that landed on the main branch in it are read (commit dates, whole days in UTC) |
| Repository visibility | Public or Private |
| Read-only GitHub token | Optional for a public repository; required for a private one |

**Token.** Without a token GitHub allows about 60 requests an hour, one per change, so the report can read at most about 50 changes. A token lifts the limit; with one the report reads up to 2,000 changes per run.

**No estimate from a partial read.** When the read does not get every change in the period (the hourly limit runs out, the period has more than about 50 changes without a token or more than 2,000 with one, the repository is not found or private, the token is refused, or GitHub cannot be reached), the page shows no hours and no export. It says what happened and how to add a read-only token. Create a fine-grained token on GitHub (Settings, Developer settings, Personal access tokens) with read-only access to Contents and Pull requests, and a short expiration. The token is used only for requests to `api.github.com` from your browser and is never stored.

## The summary

The summary is the same on the website and in the Claude Code plugin: one file renders it in both (`web/summary.js` here, `src/summary.cjs` in the plugin), and both test it against the same cases. It has seven numbered blocks under six cards, and report.md adds an eighth. Every figure says its basis: **Measured** (counted from git or GitHub) or **Estimated** (calculated). A figure a tool cannot measure is left out (no card, row or block for it) and never guessed; the blocks that remain are numbered in order.

| Block | What it shows |
|---|---|
| Cards | project complexity and readiness for AI development (1 to 10), changes in the period by size, your team (weeks, contributors, reviewers), the MSL estimate, the weeks with 8 MSL supervisors |
| 1. Project complexity | 1 to 10, the mean of three dimensions. Size: code files on a log scale (10 files 1, 100 files 4, 1,000 files 7, 10,000 files 10). Code complexity: the share of high and critical complexity findings (10 at 30%). Coupling: the share of high and critical coupling findings (10 at 60%) |
| 2. Readiness for AI development | 1 to 10, the mean of four factors. Hotspots: directories with change risk above 70 (0 at 30% of directories). Technical debt: high and critical findings (0 at 40%). Tests: test files per code file (10 at one each). Ownership: high and critical ownership findings (0 at 30%). Dependencies are listed, not scored |
| 3. Project history | contributors (the authors of the counted changes, for a merged branch of its commits; bots left out, one person with several emails counted once), reviewers (distinct people who reviewed their pull requests), changes merged, and the average days from opening a pull request to its merge, by size |
| 4. Changes by size | changes and median code lines for S, M, L and XL |
| 5. MSL estimate | one range for all changes: the midpoint of each change's calibrated range (geometric mean, as the calibration is on a log scale), summed, plus or minus 9%. Max minus min stays under 20% of min. The cost is the hours range at Pro Plan pricing, the AI-MSL service rate (the rate itself is not shown) |
| 6. MSL supervisors | hours and calendar weeks with 1, 2, 4 and 8 supervisors. One supervisor equals the MSL estimate; each doubling cuts the time by 45%, a working assumption that is not measured yet. Weeks are hours over 40 (8 hours a day, 5 days a week), next to the team's weeks |
| 7. Notes | what the figures can and cannot see |
| 8. What AI-MSL targets | in report.md only: the targets CloudGeometry states for AI-MSL, marked as targets, not measured results |

The 1 to 10 formulas are working formulas, not calibrated yet. What each tool can measure:

| | Website | Plugin |
|---|---|---|
| Changes, sizes, hours, supervisors, contributors | yes | yes, the same figures |
| Size and tests (from the file list) | yes | yes, the same figures |
| Code complexity, coupling, hotspots, debt, ownership, frameworks: so the two scores | no: they need the code analysis of the plugin | yes |
| Reviewers, days from pull request to merge | with a token | no: the plugin reads only the local clone |

## Downloads

Under the summary, next to the CSV export, the page offers the report as the three files the plugin writes:

- `report.md`: the plugin's layout: the summary, then the detail with every change.
- `report.html`: the plugin's report page. `web/report-template.html` is the same file as `plugin/src/report-template.html` in the plugin; the page puts this report.md in it. Code health is not measured on the website, so the template leaves out its parts (the project scores, where the risk sits, the code-health adjustment and the debt columns) and the hours are not adjusted for it.
- `report.pdf`: that page printed by the browser with its own print layout; choose "Save as PDF" in the print dialog.

The files are made in your browser; nothing is sent anywhere. report.html and report.pdf need the site to be opened through the local server (see Run it), which serves the template.

## How the hours are calculated

A change is one commit on the main line of the default branch (its first-parent history), as a rule one merged pull request: a new feature, a change to how something works, or a bug fix. Pull requests stacked on a feature branch reach the main line with it and are part of that change; pull requests into release or backport branches are not on the main line. A change that adds no code and no tests (a dependency bump, a docs change) is not counted.

A change is sized by the code lines it adds against the commit before it on the main line, from its list of files: test files count as tests, not code; lock files and minified, built, vendored, generated and snapshot files are left out; other files such as docs and config are not code. Sizes: S (Small) under 30, M (Medium) 30 to 149, L (Large) 150 to 999, XL (Extra large) 1000 or more. An AI-MSL run is a fixed part (requirements, specs and QA: 1.7 to 4.7 hours) plus implementation, which grows with the lines.

Each size was measured as one range of implementation hours and placed at the middle of its size on a log scale. Between these calibration points the hours grow smoothly with the logarithm of the line count, so there is no jump at 30, 150 or 1000 lines:

| Size | Calibration point | AI-MSL run at that point |
|---|---|---|
| S | 15 lines | 1.9 to 5.5 h |
| M | 67 lines | 2.0 to 6.2 h |
| L | 387 lines | 2.7 to 8.7 h |
| XL | 2000 lines | 3.7 to 12.7 h |

For example, changes of 994 and 1037 code lines get 3.3 to 11.0 and 3.3 to 11.1 hours. Below 15 lines the S value holds. Over 2000 lines the 2000-line value holds and the change is marked `*`: no change that large was measured, so the estimate for it may be low.

These are the same rules as the Claude Code plugin (`ai-msl-effort-estimator-claude-plugin`), so the two give the same changes, sizes and hours; `test/shared-cases.json` holds the cases both check. Both read the same commits in the same window and count contributors the same way: on HyperDX for 2026-09-07 to 2026-12-06 both give 406 changes, 1,478 to 1,771 hours and 52 contributors. The hours are active agent time of a clean run (failed retries and waits for human approval excluded), are provisional, and firm up as more runs are measured.

## Tests

```
node --test
```

Checks the model in `web/report.html` (values at the calibration points, no jumps at the size borders, hours never fall as lines grow, the cap over 2000 lines), the summary (the narrow range, the supervisor table, contributors, reviewers and days to acceptance, bots left out), the repository link parsing, and that the calculator shows the same values and size names.

## License

Apache License 2.0, see [LICENSE](LICENSE).
