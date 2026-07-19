# geo-auditor — AGENTS.md

Guide for any AI coding agent working in this repo (Claude, Cursor, Codex, …).
Tool-specific pointer files (e.g. `CLAUDE.md`) just redirect here.


Deterministic GEO / AI-readiness auditor, published on npm as **`geo-auditor`**
(unscoped). Scores a web page for how well AI crawlers can access, ingest and
understand it, and returns findings with concrete `what / why / how` fixes.

Public API: `audit(url)` (fetches robots.txt / sitemap.xml / llms.txt / headers)
and `auditHtml(html, { url })` (offline, HTML-only). Also ships a `bin`
(`npx geo-auditor <url>`) — a thin adapter in `src/cli.ts` that serializes the
same `Result`; it holds no scoring logic (see the "adapters only serialize" note
in `src/types.ts`).

## Commands

- `bun run typecheck` — `tsc --noEmit`
- `bun run test` — `bun test`
- `bun run build` — tsup, dual ESM + CJS + types into `dist/`

Always run typecheck **and** test before proposing a release.

## Architecture (one paragraph)

Pipeline: **Target → Resources → Checks → Score → Result**. A check is declared
with `defineCheck` (`src/checks/*`); its `requires` lists which resources to fetch
(a union — it does not gate whether the check runs). Each check returns a
`Verdict | Verdict[]` with `passed`, `severity`, `evidence`, and an optional
`fix`. Resources (`src/resources/*`) wrap the network: HTML, headers, robots.txt,
sitemap.xml, llms.txt. Scoring is in `src/score.ts`.

## Scoring model — read before changing any severity

`SEVERITY_WEIGHT = { critical: 10, warning: 3, info: 1 }`. Score is
earned/possible points × 100 per category. **`info` is NOT zero-weight** — it
contributes 1 point, so flipping an info verdict *does* move the score.
`critical` is reserved for things that block AI access outright (no HTML, not
indexable) — do not use it for "nice to have" nits.

Two version stamps:
- `ENGINE_VERSION` — auto-read from `package.json`, tracks the release.
- `SCORING_VERSION` (`src/version.ts`) — **independent**; bump it *only* when a
  score for the same input would change (new/removed check, changed weight or
  severity), so two Results sharing a `scoringVersion` are directly comparable.

## Design philosophy — the part code comments can't show

This project is **subtractive**. When a check misbehaves, the default fix is to
*remove* what made it fragile, not to add a patch on top. See `git log`:
`0.2.1: fix ... by removing code, not adding it`.

**We audit quality, deliberately stricter than "technically valid".** Concrete
consequences, so a future agent doesn't "fix" a deliberate choice:

- **No Markdown-parser dependency.** llms.txt is Markdown by spec, but a real MD
  parser would *accept* things we intentionally flag (e.g. setext/underlined
  titles, which are ambiguous for machines). We hand-roll a strict line scanner
  in `parseLlms` (`src/resources/http.ts`) on purpose.
- **`parseLlms` scope is deliberately small.** It extracts only the ATX `# `
  title (first content line) and a link count. No fence-tracking, no setext
  extraction, no reference-style links — those can't change the verdict, so they
  stay out. Don't add them "for completeness".
- **llms.txt verdicts** (`src/checks/discovery.ts`): absent → info · present but
  0 links → *warning* (a "coming soon" stub maps nothing) · present + links but
  no `# ` title → info · valid → info pass. Nothing is critical: llms.txt is
  optional, so a broken one must never cost more than simply not having one.

## Releasing

Publishing is via **npm Trusted Publishing (OIDC)** — there is **no NPM_TOKEN**,
never paste one. A pushed `v*` tag triggers `.github/workflows/release.yml`, which
re-runs typecheck + test + build and then `npm publish` with provenance
(`slsa.dev/provenance/v1`) auto-attached.

The ritual:
1. Land the work on `main` (fast-forward merge; keep history linear).
2. Bump `package.json` version; add a `CHANGELOG.md` entry; bump
   `SCORING_VERSION` **iff** scores changed.
3. `git tag vX.Y.Z && git push origin main && git push origin vX.Y.Z`
4. Watch the Release run: `gh run watch` (or `gh run list --workflow=release.yml`).
5. Verify: `npm view geo-auditor version` and confirm `dist.attestations`
   provenance is present.

## Working with the maintainer

See the gitignored local notes file (`AGENTS.local.md`) for working-style and
current roadmap notes.
