# AI-MSL Effort Estimator

A small website that runs on your own computer. Paste a link to a GitHub repository and pick a period (the last 1, 3 or 6 months): it reads the changes that landed on the main branch in that period from GitHub, with their pull requests, and estimates how long each one would take as a clean AI-MSL run, with a total for the period.

- `web/report.html`: the repository report. A summary in the client's terms (changes by size, the team, one MSL estimate range, MSL supervisors), the team's history in the period, a table of every change with its size, lines and hours, and a CSV export.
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

Every figure says its basis: **Measured** (read from GitHub) or **Estimated** (calculated).

| Block | What it shows |
|---|---|
| Summary | changes in the period by size, your team (weeks in the period, contributors, reviewers), the MSL estimate, the weeks with 8 MSL supervisors |
| Project history | contributors (the authors of the counted changes, for a merged branch of its commits; bots left out, one person with several emails counted once) and reviewers (distinct people who reviewed their pull requests). Reviewers and the days from pull request to acceptance are read only with a token |
| Changes by size | changes, median code lines and the average days from opening a pull request to its merge, for S, M, L and XL |
| MSL estimate | one range for all changes: the midpoint of each one's calibrated range (geometric mean, as the calibration is on a log scale), summed, plus or minus 9%. Max minus min stays under 20% of min. The full calibrated range per change is in the table and the CSV |
| MSL supervisors | hours and calendar weeks with 1, 2, 4 and 8 supervisors. One supervisor equals the MSL estimate; each doubling cuts the time by 45%, a working assumption that is not measured yet. Weeks are hours over 40 (8 hours a day, 5 days a week), next to the period's weeks |
| Notes | the time before the first pull request is not visible, so the team's time is a lower bound; the estimate treats every change as one of the first MSL makes in the project |

The 9%, the 45% and the 40 hours are set in `OUTLOOK` in `web/report.html`.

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
