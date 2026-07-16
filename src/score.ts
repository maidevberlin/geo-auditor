import { CATEGORIES } from "./types";
import type { Category, CategoryScore, Finding, Score, Severity } from "./types";
import { SCORING_VERSION } from "./version";

/**
 * Scoring weights — versioned data. Changing these is a scoringVersion bump and
 * lets stored Findings be re-scored without re-crawling.
 */
const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 10,
  warning: 3,
  info: 1,
};

/** Points earned out of points possible, as a 0–100 score. Empty => 100. */
function ratio(earned: number, possible: number): number {
  return possible === 0 ? 100 : Math.round((100 * earned) / possible);
}

interface Tally {
  earned: number;
  possible: number;
  count: number;
}

/**
 * Derive a Score from raw Findings. Pure and recomputable: same Findings +
 * same weights -> same Score. Every Category always appears (seeded from the
 * canonical list) so the Result shape is stable across scans and comparable
 * over time. Each Finding contributes its severity weight to its category's
 * possible points, and earns them when it passed.
 */
export function score(findings: readonly Finding[]): Score {
  const byCategory = new Map<Category, Tally>(
    CATEGORIES.map((category): [Category, Tally] => [
      category,
      { earned: 0, possible: 0, count: 0 },
    ]),
  );

  let totalEarned = 0;
  let totalPossible = 0;

  for (const f of findings) {
    const tally = byCategory.get(f.category);
    if (!tally) continue; // finding carries an off-catalogue category; ignore
    const weight = SEVERITY_WEIGHT[f.severity] ?? 0; // off-enum severity scores 0
    tally.possible += weight;
    tally.count += 1;
    totalPossible += weight;
    if (f.passed) {
      tally.earned += weight;
      totalEarned += weight;
    }
  }

  const categories: CategoryScore[] = [...byCategory.entries()].map(
    ([category, t]) => ({
      category,
      score: ratio(t.earned, t.possible),
      findingCount: t.count,
    }),
  );

  return {
    overall: ratio(totalEarned, totalPossible),
    categories,
    scoringVersion: SCORING_VERSION,
  };
}
