/**
 * geo-auditor — deterministic GEO / AI-readiness auditing for web pages.
 *
 * Two entry points:
 *   - `audit(url)`      — fetches the page + robots.txt + sitemap.xml + llms.txt
 *                        and runs every check.
 *   - `auditHtml(html)` — runs only the checks derivable from the HTML itself
 *                        (no network) — ideal for CI and unit tests.
 *
 * Both return the same structured, versioned `Result` (score + findings + fixes).
 * The lower-level pieces (registry, checks, providers) are exported too, so you
 * can compose a custom pipeline.
 */
import { registerDefaultChecks } from "./checks";
import { scanTarget } from "./pipeline";
import { CheckRegistry } from "./registry";
import { HtmlResourceProvider } from "./resources/html";
import { HttpResourceProvider } from "./resources/http";
import type { Result } from "./types";
import { normalizeUrl } from "./url";

// Built once and reused — the default checks are immutable.
let sharedRegistry: CheckRegistry | undefined;
function fullRegistry(): CheckRegistry {
  if (!sharedRegistry) sharedRegistry = registerDefaultChecks(new CheckRegistry());
  return sharedRegistry;
}

export interface AuditOptions {
  /** Override the set of checks to run. Defaults to all shipped checks. */
  readonly registry?: CheckRegistry;
}

/**
 * Audit a live URL. Fetches the page (following redirects) plus the origin's
 * robots.txt, sitemap.xml and llms.txt, then runs every check. The URL is
 * tolerant: a bare host like `www.example.com` is qualified to `https://` for you.
 */
export async function audit(url: string, options: AuditOptions = {}): Promise<Result> {
  return scanTarget(
    { url: normalizeUrl(url) },
    { provider: new HttpResourceProvider(), registry: options.registry ?? fullRegistry() },
  );
}

export interface AuditHtmlOptions {
  /** The page's real URL — used by canonical / clean-URL / HTTPS checks. */
  readonly url?: string;
  /** Override the set of checks to consider. Defaults to all shipped checks. */
  readonly registry?: CheckRegistry;
}

/**
 * Audit a raw HTML string with no network access. Runs only the checks that need
 * nothing beyond the HTML; network-dependent signals (robots.txt, sitemap.xml,
 * llms.txt, response headers) are skipped — use {@link audit} to cover those.
 */
export async function auditHtml(html: string, options: AuditHtmlOptions = {}): Promise<Result> {
  const base = options.registry ?? fullRegistry();
  const htmlOnly = base.all().filter((c) => c.requires.every((kind) => kind === "html"));
  const registry = new CheckRegistry().registerAll(htmlOnly);
  const url = options.url === undefined ? undefined : normalizeUrl(options.url);
  return scanTarget(
    { url: url ?? "https://example.com/" },
    { provider: new HtmlResourceProvider(html, url), registry },
  );
}

// ---------------------------------------------------------------------------
// Lower-level building blocks — compose your own pipeline if you need to.
// ---------------------------------------------------------------------------

export type {
  Category,
  CategoryScore,
  Check,
  CheckContext,
  CheckScope,
  Finding,
  Fix,
  Resource,
  ResourceBundle,
  ResourceKind,
  Result,
  Score,
  Severity,
  Site,
  Target,
} from "./types";
export { CATEGORIES, CATEGORY_LABELS } from "./types";
export { CheckRegistry, defaultRegistry, requiredResourceKinds } from "./registry";
export { bundle, NullResourceProvider, type ResourceProvider } from "./resources/provider";
export { getDocument, HttpResourceProvider, visibleText } from "./resources/http";
export { HtmlResourceProvider } from "./resources/html";
export type {
  HeadersValue,
  HtmlValue,
  LlmsValue,
  Robots,
  RobotsValue,
  SitemapValue,
} from "./resources/http";
export { defaultChecks, defineCheck, readJsonLd, registerDefaultChecks } from "./checks";
export type { CheckSpec, JsonLd, JsonLdNode, Verdict } from "./checks";
export { score } from "./score";
export { scanTarget, type ScanOptions } from "./pipeline";
export { ENGINE_VERSION, SCORING_VERSION } from "./version";
