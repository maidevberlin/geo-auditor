import { describe, expect, test } from "bun:test";
import { cleanUrls, llmsTxt, sitemapPresent } from "../src/checks/discovery";
import { context, htmlResource, llmsResource, robotsResource, sitemapResource, run } from "./helpers";

describe("discovery.sitemap", () => {
  test("passes when a valid sitemap exists and is referenced", async () => {
    const robots = "User-agent: *\nDisallow:\nSitemap: https://example.com/sitemap.xml";
    const f = await run(sitemapPresent, context([sitemapResource({ entryCount: 10 }), robotsResource(robots)]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("referenced in robots.txt");
  });
  test("passes but notes when not referenced in robots", async () => {
    const f = await run(
      sitemapPresent,
      context([sitemapResource(), robotsResource("User-agent: *\nDisallow:")]),
    );
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("not referenced");
  });
  test("fails when absent", async () => {
    const f = await run(
      sitemapPresent,
      context([sitemapResource({ present: false, status: 404 }), robotsResource("User-agent: *")]),
    );
    expect(f.passed).toBe(false);
  });
});

describe("discovery.llms-txt", () => {
  test("passes when present", async () => {
    const f = await run(llmsTxt, context([llmsResource(true)]));
    expect(f.passed).toBe(true);
  });
  test("fails when absent", async () => {
    const f = await run(llmsTxt, context([llmsResource(false)]));
    expect(f.passed).toBe(false);
  });
});

describe("discovery.clean-urls", () => {
  test("passes for a clean path", async () => {
    const f = await run(cleanUrls, context([htmlResource("<html></html>", { finalUrl: "https://example.com/blog/ai-readiness" })]));
    expect(f.passed).toBe(true);
  });
  test("fails on query string", async () => {
    const f = await run(cleanUrls, context([htmlResource("<html></html>", { finalUrl: "https://example.com/p?id=7" })]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("query string");
  });
  test("fails on underscores and file extension", async () => {
    const f = await run(cleanUrls, context([htmlResource("<html></html>", { finalUrl: "https://example.com/My_Page.php" })]));
    expect(f.passed).toBe(false);
  });
  test("passes for a date-based blog URL (year is not an opaque id)", async () => {
    const f = await run(cleanUrls, context([htmlResource("<html></html>", { finalUrl: "https://example.com/2024/03/ai-readiness" })]));
    expect(f.passed).toBe(true);
  });
  test("fails on a long opaque numeric id", async () => {
    const f = await run(cleanUrls, context([htmlResource("<html></html>", { finalUrl: "https://example.com/p/123456" })]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("opaque numeric id");
  });
});
