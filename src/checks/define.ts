import type {
  Category,
  Check,
  CheckContext,
  CheckScope,
  Finding,
  Fix,
  ResourceKind,
  Severity,
} from "../types";

/**
 * A Check's judgement, minus the bookkeeping (checkId, category) that
 * `defineCheck` stamps on. `id` defaults to the check's id; set it only when a
 * Check emits several distinct Findings.
 */
export interface Verdict {
  readonly id?: string;
  readonly passed: boolean;
  readonly severity: Severity;
  readonly evidence: string;
  readonly fix?: Fix;
}

export interface CheckSpec {
  readonly id: string;
  readonly version?: string;
  readonly scope: CheckScope;
  readonly category: Category;
  readonly requires: readonly ResourceKind[];
  evaluate(ctx: CheckContext): Verdict | Verdict[] | Promise<Verdict | Verdict[]>;
}

/**
 * Build a Check from a spec, turning its Verdict(s) into full Findings. Keeps
 * each Check focused on its judgement instead of repeating checkId/category on
 * every Finding.
 */
export function defineCheck(spec: CheckSpec): Check {
  return {
    id: spec.id,
    version: spec.version ?? "1.0.0",
    scope: spec.scope,
    category: spec.category,
    requires: spec.requires,
    async run(ctx) {
      const result = await spec.evaluate(ctx);
      const verdicts = Array.isArray(result) ? result : [result];
      return verdicts.map(
        (v): Finding => ({
          id: v.id ?? spec.id,
          checkId: spec.id,
          category: spec.category,
          severity: v.severity,
          passed: v.passed,
          evidence: v.evidence,
          ...(v.fix ? { fix: v.fix } : {}),
        }),
      );
    },
  };
}
