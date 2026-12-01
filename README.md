# AI-MSL Effort Estimator

A small website that runs on your own computer. Paste a link to a GitHub repository and pick a period: it reads the pull requests merged in that period from GitHub and estimates how long each one would take as a clean AI-MSL run, with a total for the period.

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
| From, To | The period in which the pull requests were merged |
| Repository visibility | Public or Private |
| Read-only GitHub token | Optional for a public repository; required for a private one |

**Token.** Without a token GitHub allows about 60 requests an hour, so the report covers at most about 55 pull requests; when the limit runs out the report is marked partial. A token lifts the limit. Create a fine-grained token on GitHub (Settings, Developer settings, Personal access tokens) with read-only access to Contents and Pull requests, and a short expiration. The token is used only for requests to `api.github.com` from your browser and is never stored.

## How the hours are calculated

A pull request is sized by the lines it adds: XS under 30, S 30 to 149, M 150 to 999, L 1000 or more. An AI-MSL run is a fixed part (requirements, specs and QA: 1.7 to 4.7 hours) plus implementation, which grows with the lines.

Each size was measured as one range of implementation hours and placed at the middle of its size on a log scale. Between these calibration points the hours grow smoothly with the logarithm of the line count, so there is no jump at 30, 150 or 1000 lines:

| Size | Calibration point | AI-MSL run at that point |
|---|---|---|
| XS | 15 lines | 1.9 to 5.5 h |
| S | 67 lines | 2.0 to 6.2 h |
| M | 387 lines | 2.7 to 8.7 h |
| L | 2000 lines | 3.7 to 12.7 h |

For example, pull requests of 994 and 1037 lines get 3.3 to 11.0 and 3.3 to 11.1 hours. Below 15 lines the XS value holds. Over 2000 lines the 2000-line value holds and the pull request is marked `*`: no change that large was measured, so the estimate for it may be low.

The site counts every added line, including tests, docs and lock files, so treat it as a quick first look. The hours are active agent time of a clean run (failed retries and waits for human approval excluded), are provisional, and firm up as more runs are measured.

## Tests

```
node --test
```

Checks the model in `web/report.html` (values at the calibration points, no jumps at the size borders, hours never fall as lines grow, the cap over 2000 lines), the repository link parsing, and that the calculator shows the same values and size names.

## License

Apache License 2.0, see [LICENSE](LICENSE).
