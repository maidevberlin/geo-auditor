import { describe, expect, test } from "bun:test";
import { author, dates, lastModified, sameAs } from "../src/checks/freshness";
import { context, headersResource, htmlResource, run } from "./helpers";

function ld(obj: unknown): string {
  return `<html><head><script type="application/ld+json">${JSON.stringify(obj)}</script></head></html>`;
}

describe("freshness.dates", () => {
  test("passes with JSON-LD date", async () => {
    const f = await run(dates, context([htmlResource(ld({ "@type": "Article", datePublished: "2026-01-01" }))]));
    expect(f.passed).toBe(true);
  });
  test("passes with <time datetime>", async () => {
    const f = await run(dates, context([htmlResource('<time datetime="2026-01-01">Jan</time>')]));
    expect(f.passed).toBe(true);
  });
  test("fails with no date", async () => {
    const f = await run(dates, context([htmlResource("<html></html>")]));
    expect(f.passed).toBe(false);
  });
});

describe("freshness.last-modified", () => {
  test("passes when header present", async () => {
    const f = await run(lastModified, context([headersResource({ "last-modified": "Wed, 01 Jan 2026 00:00:00 GMT" })]));
    expect(f.passed).toBe(true);
  });
  test("fails when absent", async () => {
    const f = await run(lastModified, context([headersResource({})]));
    expect(f.passed).toBe(false);
  });
});

describe("freshness.author", () => {
  test("passes with JSON-LD author", async () => {
    const f = await run(author, context([htmlResource(ld({ "@type": "Article", author: { name: "A" } }))]));
    expect(f.passed).toBe(true);
  });
  test("passes with meta author", async () => {
    const f = await run(author, context([htmlResource('<meta name="author" content="Jane">')]));
    expect(f.passed).toBe(true);
  });
  test("fails without attribution", async () => {
    const f = await run(author, context([htmlResource("<html></html>")]));
    expect(f.passed).toBe(false);
  });
});

describe("freshness.same-as", () => {
  test("passes with authoritative sameAs", async () => {
    const html = ld({ "@type": "Organization", sameAs: ["https://www.linkedin.com/company/x"] });
    const f = await run(sameAs, context([htmlResource(html)]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("linkedin.com");
  });
  test("fails when sameAs points nowhere authoritative", async () => {
    const html = ld({ "@type": "Organization", sameAs: ["https://random.example/x"] });
    const f = await run(sameAs, context([htmlResource(html)]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("none point");
  });
  test("fails with no sameAs", async () => {
    const f = await run(sameAs, context([htmlResource(ld({ "@type": "Organization" }))]));
    expect(f.passed).toBe(false);
  });
});
