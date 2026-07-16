import type { Finding, Result, Target } from "./types";
import {
  CheckRegistry,
  defaultRegistry,
  requiredResourceKinds,
} from "./registry";
import {
  bundle,
  NullResourceProvider,
  type ResourceProvider,
} from "./resources/provider";
import { score } from "./score";
import { ENGINE_VERSION, SCORING_VERSION } from "./version";

export interface ScanOptions {
  /** Where Resources come from. Defaults to a no-op provider. */
  readonly provider?: ResourceProvider;
  /** Which Checks to run. Defaults to the shared registry. */
  readonly registry?: CheckRegistry;
}

/**
 * Run one Target through the full pipeline:
 *   Target -> Resources (fetch once) -> Checks (analyze) -> Score -> Result
 *
 * A single-URL scan runs every Check — page-scope (about this Target) and
 * site-scope (about its origin), since one URL is exactly one origin. When
 * crawling lands, a site pipeline will run page-scope Checks per URL and
 * site-scope Checks once for the whole crawl.
 *
 * With no Checks registered and the null provider, this produces an empty but
 * well-formed Result — the end-to-end skeleton.
 */
export async function scanTarget(
  target: Target,
  options: ScanOptions = {},
): Promise<Result> {
  const provider = options.provider ?? new NullResourceProvider();
  const registry = options.registry ?? defaultRegistry;

  const checks = registry.all();

  // Fetch exactly the Resources these Checks require, once, then share them.
  const required = [...requiredResourceKinds(checks)];
  const resources = await provider.fetch(target, required);
  const ctx = { target, resources: bundle(resources) };

  const findings: Finding[] = [];
  for (const check of checks) {
    findings.push(...(await check.run(ctx)));
  }

  return {
    target: target.url,
    engineVersion: ENGINE_VERSION,
    scoringVersion: SCORING_VERSION,
    scannedAt: new Date().toISOString(),
    score: score(findings),
    findings,
  };
}
