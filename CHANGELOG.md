# Changelog

All notable changes to this project are documented here. This project adheres to
[Semantic Versioning](https://semver.org/).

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
