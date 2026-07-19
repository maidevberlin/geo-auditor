# Changelog

All notable changes to this project are documented here. This project adheres to
[Semantic Versioning](https://semver.org/).

## [0.4.3]

Docs-only. Move the license badge off shields.io too — it used the same
`img.shields.io` provider that was 5xx-ing, so it also rendered broken. Now a
static badgen badge (no registry lookup, nothing to time out). No shields.io badges
remain. No code, scoring, or API changes.

## [0.4.2]

Docs-only. Switch the npm-version badge to badgen.net — the shields.io `npm/v`
endpoint was returning Cloudflare 5xx, so the badge rendered as a broken image on
the npm page. Republished so the npm-hosted README picks up the fix. No code,
scoring, or API changes.

## [0.4.1]

**Tolerant URLs.** `audit()` (and so `npx geo-auditor <url>`) now accepts a bare
host — `www.example.com`, `example.com/blog` — and qualifies it to `https://` for
you. An explicit scheme is left untouched, so `http://…` stays `http`; whitespace
from a paste is trimmed. Normalization happens once at the entry point, so every
check and the fetch layer see the canonical URL. No scoring impact.

## [0.4.0]

**New: a zero-install CLI.** `geo-auditor` now ships a `bin`, so anyone can audit a
page without cloning or building:

```bash
npx geo-auditor https://example.com          # report to the terminal
npx geo-auditor https://example.com --min 90 # exit 1 below 90 — a CI gate
npx geo-auditor --html page.html --url https://acme.com/
curl -s https://acme.com | npx geo-auditor - --url https://acme.com/
npx geo-auditor https://example.com --json   # raw JSON Result
```

The CLI is a thin adapter — it parses argv and serializes the same versioned
`Result` the library returns, adding no scoring logic of its own. Colors auto-disable
on non-TTY pipes and under `NO_COLOR`.

**BREAKING — the two entry points were renamed for a cleaner surface.** The live-URL
audit is now the primary `audit`, and the offline HTML-only audit is `auditHtml`:

- `auditUrl(url)` → **`audit(url)`** — fetch and audit a live page plus its
  robots.txt / sitemap.xml / llms.txt / headers.
- `audit(html, { url })` → **`auditHtml(html, { url })`** — audit a raw HTML string
  with no network (CI-friendly).

The exported options interface `AuditUrlOptions` is likewise renamed to `AuditOptions`;
`AuditHtmlOptions` is unchanged. Behaviour, checks and scoring are identical — this is
a pure rename, so `SCORING_VERSION` is unchanged and Results remain comparable across
0.3.x ↔ 0.4.0. Migrate by swapping the names: the old `audit(html, …)` becomes
`auditHtml(html, …)`, and calls that fetched a URL move from `auditUrl` to `audit`.

## [0.3.0]

**`discovery.llms-txt` now audits the file, not just its presence.** Previously any
`200` at `/llms.txt` passed — including a "coming soon" stub that maps nothing. The
check now reads the [llms.txt](https://llmstxt.org/) and judges whether it does its
job, weighting each defect by how much it hurts:

- **Absent** → info (unchanged; the convention is emerging, so not having one is fine).
- **Published but lists no links** — it maps no content → warning.
- **Published, has links, but no `# ` title on the first line** (e.g. an underlined
  "setext" heading) → info; the file works but is poorly named for a machine.
- **Otherwise** → info pass, e.g. `llms.txt found: "Acme Docs" — 42 links.`

Nothing here is `critical`: llms.txt is optional, so a broken one can't cost more than
not having one. Link detection counts the reliable `](url)` signature, so bracketed
link text and inline links still count. The resource's low-value `bytes` field is
replaced by the parsed `{title, links}` — a dependency-free line scan (`parseLlms`).
We audit *quality*, which is deliberately stricter than "valid Markdown", so we don't
pull in a Markdown parser.

Note: present-but-inadequate files now fail where they passed, so `SCORING_VERSION`
bumps to `0.3.0` — scores compare within a scoring version, not across this bump.

## [0.2.1]

A pre-release code review of 0.2.0 found several bugs. Rather than patch each, this
release **removes** the code that caused them — it is a net-smaller release.

- **Removed `crawler.http-status`.** It duplicated `crawler.page-indexable`'s HTTP
  status check and was the root cause of most of the review's findings (it reported
  a fabricated `200` for `audit(html)`, flagged benign http→https upgrades as
  redirects, and double-counted broken pages). `page-indexable` already covers
  reachability and status; redirect-surfacing added little for GEO. Its duplicated
  `sameUrl` helper went with it.
- **`content.text-present`: dropped the `<main>`/`<article>` scoping** added in
  0.2.0. It double-counted a nested `<article>` and false-failed real content that
  lived outside an empty `<main>`. The check now counts body text minus chrome
  (`nav`/`header`/`footer`/`aside`) — simpler, and correct in both cases.
- **`meta.html-lang`: removed the raw-HTML regex fallback.** The DOM read alone is
  reliable; the fallback's only effect was to mistake `xml:lang` / `data-*-lang`
  for a real `lang` (a false pass).
- **`discovery.clean-urls`: replaced the year-window heuristic** with a single rule
  — only 5+ digit path segments read as opaque ids. Removes both the false positive
  and the false negative the review found.
- `schema.answer-format` evidence clarified (JSON-LD).

Note: a check was removed and scoring refined, so `SCORING_VERSION` bumps to
`0.2.1` — scores are comparable within a scoring version, not across this bump.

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
