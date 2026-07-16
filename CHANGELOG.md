# Changelog

All notable changes to this project are documented here. This project adheres to
[Semantic Versioning](https://semver.org/).

## [0.1.0] — unreleased

Initial public release.

- `auditUrl(url)` — fetch and audit a live page plus its robots.txt, sitemap.xml
  and llms.txt.
- `audit(html, { url })` — audit a raw HTML string with no network (CI-friendly).
- ~two dozen deterministic, versioned checks across six categories, each with a
  concrete fix.
- Exported building blocks (`scanTarget`, `CheckRegistry`, `defineCheck`,
  resource providers) for custom pipelines.
