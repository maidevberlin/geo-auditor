/**
 * Core domain types for the AI-Readiness engine.
 *
 * The pipeline speaks in these nouns, in this order:
 *   Target -> Resources (fetch once) -> Checks (analyze) -> Score -> Result
 *
 * Everything here is transport-agnostic. Adapters (CLI/API/MCP/worker/UI) never
 * add to these types; they only serialize them.
 */

// ---------------------------------------------------------------------------
// Target & Site
// ---------------------------------------------------------------------------

/** A single URL. The atomic unit of a scan. */
export interface Target {
  /** Canonical, already-normalized URL. */
  readonly url: string;
}

/** A set of Targets produced by crawling one origin. Scans aggregate over it. */
export interface Site {
  /** Origin (scheme + host [+ port]) shared by every Target. */
  readonly origin: string;
  readonly targets: readonly Target[];
}

// ---------------------------------------------------------------------------
// Resources
// ---------------------------------------------------------------------------

/**
 * The kinds of artifact the engine can fetch for a Target. A Resource Provider
 * produces these; Checks declare which they need and only ever read them.
 * New input kind = extend this union + teach a provider to produce it.
 */
export type ResourceKind =
  | "html" // raw, unrendered HTML of the Target
  | "headers" // HTTP response headers of the Target
  | "robotsTxt" // /robots.txt of the origin
  | "sitemapXml" // sitemap referenced by robots or at the well-known path
  | "llmsTxt"; // /llms.txt of the origin

/**
 * A fetched artifact of a Target. Fetched once, cached, shared across all Checks.
 * `value` is the typed/parsed payload for the kind (raw string for now; parsers
 * come with real checks). `ok=false` means the fetch failed — Checks decide what
 * a missing Resource means for their Findings.
 */
export interface Resource<T = unknown> {
  readonly kind: ResourceKind;
  /** The URL this artifact was actually fetched from. */
  readonly url: string;
  readonly ok: boolean;
  readonly status?: number;
  readonly value: T | null;
  readonly error?: string;
  /** ISO timestamp of the fetch. */
  readonly fetchedAt: string;
}

/** Read-only view over the Resources available to a Check. */
export interface ResourceBundle {
  get<T = unknown>(kind: ResourceKind): Resource<T> | undefined;
  has(kind: ResourceKind): boolean;
}

// ---------------------------------------------------------------------------
// Checks & Findings
// ---------------------------------------------------------------------------

/** Where a Check runs: per Target, or once per crawl. */
export type CheckScope = "page" | "site";

/**
 * Categories from the v1 signal catalogue. Declared once as a runtime list;
 * the `Category` type is derived from it, so the union and the enumerable list
 * never drift. Score derivation iterates this to keep the Result shape stable.
 */
export const CATEGORIES = [
  "crawler-access",
  "content-ingestibility",
  "structured-data",
  "metadata-identity",
  "discovery-guidance",
  "freshness-trust",
] as const;

export type Category = (typeof CATEGORIES)[number];

/** Human-readable category names. One source of truth for UI and email. */
export const CATEGORY_LABELS: Record<Category, string> = {
  "crawler-access": "Crawler access",
  "content-ingestibility": "Content ingestibility",
  "structured-data": "Structured data",
  "metadata-identity": "Metadata & identity",
  "discovery-guidance": "Discovery & AI-guidance",
  "freshness-trust": "Freshness & trust",
};

export type Severity = "critical" | "warning" | "info";

/** An explicit, actionable remediation for a failed Finding. */
export interface Fix {
  readonly what: string;
  readonly why: string;
  readonly how: string;
}

/**
 * The output of a Check. Human- and machine-readable. Carries a stable id, an
 * enum severity, terse evidence, and — when not passed — an explicit fix.
 */
export interface Finding {
  /** Stable id, unique within a Result, e.g. "robots.ai-bots-allowed". */
  readonly id: string;
  readonly checkId: string;
  readonly category: Category;
  readonly severity: Severity;
  readonly passed: boolean;
  /** Terse, concrete evidence for the verdict. */
  readonly evidence: string;
  /** Present when `passed` is false. */
  readonly fix?: Fix;
}

/** What a Check receives. It never fetches — Resources are handed to it. */
export interface CheckContext {
  readonly target: Target;
  readonly resources: ResourceBundle;
}

/**
 * A pure analysis unit. Declares its scope and the Resources it needs; returns
 * Findings. Independent of every other Check. Versioned so scores stay
 * comparable over time.
 */
export interface Check {
  /** Stable identifier, e.g. "robots-ai-bots". */
  readonly id: string;
  readonly version: string;
  readonly scope: CheckScope;
  readonly category: Category;
  /** Resource kinds this Check reads. The engine guarantees these are fetched. */
  readonly requires: readonly ResourceKind[];
  run(ctx: CheckContext): Finding[] | Promise<Finding[]>;
}

// ---------------------------------------------------------------------------
// Score & Result
// ---------------------------------------------------------------------------

export interface CategoryScore {
  readonly category: Category;
  /** 0–100. */
  readonly score: number;
  readonly findingCount: number;
}

/**
 * Derived from raw Findings and recomputable — reweight and re-score history
 * without re-crawling. Stamped with the scoring version that produced it.
 */
export interface Score {
  /** 0–100. */
  readonly overall: number;
  readonly categories: readonly CategoryScore[];
  readonly scoringVersion: string;
}

/**
 * The single structured object the whole system speaks in. One shape serves
 * API, MCP, UI, and stored history — no per-surface reshaping.
 */
export interface Result {
  readonly target: string;
  readonly engineVersion: string;
  readonly scoringVersion: string;
  /** ISO timestamp. */
  readonly scannedAt: string;
  readonly score: Score;
  readonly findings: readonly Finding[];
}
