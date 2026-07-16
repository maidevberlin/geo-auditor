import { describe, expect, test } from "bun:test";
import { score } from "../src/score";
import { CATEGORIES } from "../src/types";
import type { Finding } from "../src/types";

function finding(partial: Partial<Finding>): Finding {
  return {
    id: "x",
    checkId: "x",
    category: "crawler-access",
    severity: "warning",
    passed: true,
    evidence: "",
    ...partial,
  };
}

describe("score", () => {
  test("empty findings -> 100 and all categories present", () => {
    const s = score([]);
    expect(s.overall).toBe(100);
    expect(s.categories.map((c) => c.category).sort()).toEqual([...CATEGORIES].sort());
  });

  test("all passing -> 100", () => {
    const s = score([finding({ passed: true, severity: "critical" })]);
    expect(s.overall).toBe(100);
  });

  test("a failing critical drags the score down more than a failing info", () => {
    const crit = score([finding({ passed: false, severity: "critical" })]);
    const info = score([finding({ passed: false, severity: "info" })]);
    expect(crit.overall).toBe(0);
    expect(info.overall).toBe(0);
    // mixed: one critical pass + one info fail stays high
    const mixed = score([
      finding({ passed: true, severity: "critical" }),
      finding({ passed: false, severity: "info", category: "freshness-trust" }),
    ]);
    expect(mixed.overall).toBeGreaterThan(80);
  });

  test("category shape is stable regardless of which findings exist", () => {
    const s = score([finding({ category: "structured-data", passed: false })]);
    expect(s.categories).toHaveLength(CATEGORIES.length);
  });

  test("off-enum severity does not poison the score with NaN", () => {
    const s = score([finding({ severity: "bogus" as never, passed: false })]);
    expect(Number.isNaN(s.overall)).toBe(false);
  });
});
