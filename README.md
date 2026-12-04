# AI-MSL Effort Estimator

A small website that runs on your own computer. Paste a link to a GitHub repository and pick a period (the last 1, 3 or 6 months): it reads the pull requests merged in that period from GitHub and estimates how long each one would take as a clean AI-MSL run, with a total for the period.

- `web/report.html`: the repository report. A table of every pull request with its size, lines and hours, a breakdown by size, a total, and a CSV export.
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
| Period | The last 1, 3 or 6 months up to today (default 1 month); the pull requests merged in it are read |
| Repository visibility | Public or Private |
| Read-only GitHub token | Optional for a public repository; required for a private one |

**Token.** Without a token GitHub allows about 60 requests an hour, so the report can read at most about 55 pull requests. A token lifts the limit; with one the report reads up to 2,000 pull requests per run.

**No estimate from a partial read.** When the read does not get every pull request in the period (the hourly limit runs out, the period has more than about 55 pull requests without a token or more than 2,000 with one, the repository is not found or private, the token is refused, or GitHub cannot be reached), the page shows no hours and no export. It says what happened and how to add a read-only token. Create a fine-grained token on GitHub (Settings, Developer settings, Personal access tokens) with read-only access to Contents and Pull requests, and a short expiration. The token is used only for requests to `api.github.com` from your browser and is never stored.

## How the hours are calculated

A change is one merged pull request: a new feature, a change to how something works, or a bug fix. A pull request is sized by the lines it adds: S (Small) under 30, M (Medium) 30 to 149, L (Large) 150 to 999, XL (Extra large) 1000 or more. An AI-MSL run is a fixed part (requirements, specs and QA: 1.7 to 4.7 hours) plus implementation, which grows with the lines.

Each size was measured as one range of implementation hours and placed at the middle of its size on a log scale. Between these calibration points the hours grow smoothly with the logarithm of the line count, so there is no jump at 30, 150 or 1000 lines:

| Size | Calibration point | AI-MSL run at that point |
|---|---|---|
| S | 15 lines | 1.9 to 5.5 h |
| M | 67 lines | 2.0 to 6.2 h |
| L | 387 lines | 2.7 to 8.7 h |
| XL | 2000 lines | 3.7 to 12.7 h |

For example, pull requests of 994 and 1037 lines get 3.3 to 11.0 and 3.3 to 11.1 hours. Below 15 lines the S value holds. Over 2000 lines the 2000-line value holds and the pull request is marked `*`: no change that large was measured, so the estimate for it may be low.

The site counts every added line, including tests, docs and lock files, so treat it as a quick first look. The hours are active agent time of a clean run (failed retries and waits for human approval excluded), are provisional, and firm up as more runs are measured.

## Tests

```
node --test
```

Checks the model in `web/report.html` (values at the calibration points, no jumps at the size borders, hours never fall as lines grow, the cap over 2000 lines), the repository link parsing, and that the calculator shows the same values and size names.

## License

Apache License 2.0, see [LICENSE](LICENSE).
