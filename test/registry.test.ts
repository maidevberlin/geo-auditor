import { describe, expect, test } from "bun:test";
import { CheckRegistry, requiredResourceKinds } from "../src/registry";
import { defaultChecks, registerDefaultChecks } from "../src/checks";
import type { Check } from "../src/types";

const stub = (id: string, over: Partial<Check> = {}): Check => ({
  id,
  version: "1.0.0",
  scope: "page",
  category: "crawler-access",
  requires: [],
  run: () => [],
  ...over,
});

describe("CheckRegistry", () => {
  test("registers and lists checks", () => {
    const r = new CheckRegistry().registerAll([stub("a"), stub("b")]);
    expect(r.all().map((c) => c.id)).toEqual(["a", "b"]);
  });

  test("rejects duplicate ids", () => {
    const r = new CheckRegistry().register(stub("a"));
    expect(() => r.register(stub("a"))).toThrow(/already registered/);
  });

  test("filters by scope", () => {
    const r = new CheckRegistry().registerAll([stub("a", { scope: "page" }), stub("b", { scope: "site" })]);
    expect(r.byScope("site").map((c) => c.id)).toEqual(["b"]);
  });

  test("requiredResourceKinds unions requirements", () => {
    const checks = [stub("a", { requires: ["html"] }), stub("b", { requires: ["html", "robotsTxt"] })];
    expect([...requiredResourceKinds(checks)].sort()).toEqual(["html", "robotsTxt"]);
  });
});

describe("defaultChecks", () => {
  test("all ids are unique", () => {
    const ids = defaultChecks.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("registerDefaultChecks registers the whole set", () => {
    const r = registerDefaultChecks(new CheckRegistry());
    expect(r.all()).toHaveLength(defaultChecks.length);
  });

  test("every check declares at least one required resource", () => {
    for (const c of defaultChecks) {
      expect(c.requires.length).toBeGreaterThan(0);
    }
  });
});
