# Changelog

All notable changes to this project are documented here. This project adheres to
[Semantic Versioning](https://semver.org/).

## [0.2.0]

New checks:
- `crawler.http-status` — flags non-2xx responses and surfaces redirects (links
  should point at the final URL).
- `schema.answer-format` — detects FAQPage / QAPage / HowTo structured data,
  which answer engines cite heavily.

Fixes & improvements:
- `content.text-present` now measures words **within `<main>`/`<article>`** when a
  landmark exists, so a JS shell can't clear the bar on nav/footer boilerplate.
- `meta.html-lang` detects `<html lang>` robustly (parser-quirk-proof, with a
  raw-HTML fallback) — fixes possible false "no lang" results.
- `crawler.answer-bots-allowed` distinguishes a robots.txt **fetch error** (access
  unverified) from a genuinely **absent** robots.txt (allowed by default).
- `discovery.clean-urls` no longer flags 4-digit **year** segments (e.g.
  `/2024/03/post`) as opaque numeric ids.

Note: this adds checks and refines scoring, so `SCORING_VERSION` bumps to `0.2.0`
— scores are comparable within a scoring version, not across this bump.

## [0.1.2]

- `ENGINE_VERSION` (stamped as `engineVersion` on every Result) now tracks the
  package version automatically, so it no longer drifts from the release.
- Expose `./package.json` via the `exports` map so tools can read the version.

## [0.1.1]

- Docs: add npm / CI / license badges to the README.
- First release published via GitHub Actions with npm Trusted Publishing (OIDC)
  and provenance.

## [0.1.0]

Initial public release.

- `auditUrl(url)` — fetch and audit a live page plus its robots.txt, sitemap.xml
  and llms.txt.
- `audit(html, { url })` — audit a raw HTML string with no network (CI-friendly).
- ~two dozen deterministic, versioned checks across six categories, each with a
  concrete fix.
- Exported building blocks (`scanTarget`, `CheckRegistry`, `defineCheck`,
  resource providers) for custom pipelines.
