import { describe, expect, test } from "bun:test";
import {
  answerSchema,
  entitySchema,
  headingHierarchy,
  jsonLd,
  readJsonLd,
  schemaCompleteness,
} from "../src/checks/structured-data";
import { getDocument } from "../src/resources/http";
import { context, htmlResource, run } from "./helpers";

function ld(obj: unknown): string {
  return `<html><head><script type="application/ld+json">${JSON.stringify(obj)}</script></head></html>`;
}

describe("readJsonLd", () => {
  test("flattens @graph and collects @type", () => {
    const html = ld({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "Organization", name: "X" },
        { "@type": ["WebSite", "CreativeWork"], name: "Y" },
      ],
    });
    const parsed = readJsonLd(getDocument(htmlResource(html))!);
    expect(parsed.nodes.length).toBe(3); // wrapper + 2 graph members
    expect([...parsed.types].sort()).toEqual(["CreativeWork", "Organization", "WebSite"]);
  });
});

describe("schema.json-ld", () => {
  test("passes with valid JSON-LD", async () => {
    const f = await run(jsonLd, context([htmlResource(ld({ "@type": "Organization", name: "X" }))]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("Organization");
  });
  test("fails with none", async () => {
    const f = await run(jsonLd, context([htmlResource("<html></html>")]));
    expect(f.passed).toBe(false);
  });
  test("fails when all blocks are invalid JSON", async () => {
    const html = '<html><head><script type="application/ld+json">{bad json,}</script></head></html>';
    const f = await run(jsonLd, context([htmlResource(html)]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("valid JSON");
  });
});

describe("schema.entity", () => {
  test("passes when an entity type is present", async () => {
    const f = await run(entitySchema, context([htmlResource(ld({ "@type": "Person", name: "A" }))]));
    expect(f.passed).toBe(true);
  });
  test("fails with only non-entity types", async () => {
    const f = await run(entitySchema, context([htmlResource(ld({ "@type": "BreadcrumbList" }))]));
    expect(f.passed).toBe(false);
  });
});

describe("schema.completeness", () => {
  test("passes when all key fields present", async () => {
    const html = ld({
      "@type": "Organization",
      name: "X",
      url: "https://x.com",
      description: "d",
      sameAs: ["https://linkedin.com/company/x"],
    });
    const f = await run(schemaCompleteness, context([htmlResource(html)]));
    expect(f.passed).toBe(true);
  });
  test("fails and lists missing fields", async () => {
    const f = await run(
      schemaCompleteness,
      context([htmlResource(ld({ "@type": "Organization", name: "X", url: "https://x.com" }))]),
    );
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("description");
    expect(f.evidence).toContain("sameAs");
  });
});

describe("schema.answer-format", () => {
  test("passes with FAQPage", async () => {
    const f = await run(answerSchema, context([htmlResource(ld({ "@type": "FAQPage" }))]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("FAQPage");
  });
  test("passes with HowTo", async () => {
    const f = await run(answerSchema, context([htmlResource(ld({ "@type": "HowTo" }))]));
    expect(f.passed).toBe(true);
  });
  test("fails without answer-format schema", async () => {
    const f = await run(answerSchema, context([htmlResource(ld({ "@type": "Organization", name: "X" }))]));
    expect(f.passed).toBe(false);
    expect(f.fix).toBeDefined();
  });
});

describe("content.heading-hierarchy", () => {
  test("passes with single h1 in order", async () => {
    const f = await run(headingHierarchy, context([htmlResource("<h1>a</h1><h2>b</h2><h3>c</h3>")]));
    expect(f.passed).toBe(true);
  });
  test("fails with multiple h1", async () => {
    const f = await run(headingHierarchy, context([htmlResource("<h1>a</h1><h1>b</h1>")]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("h1");
  });
  test("fails on skipped level", async () => {
    const f = await run(headingHierarchy, context([htmlResource("<h1>a</h1><h4>b</h4>")]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("jumps");
  });
});
