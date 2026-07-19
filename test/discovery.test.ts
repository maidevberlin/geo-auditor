import { describe, expect, test } from "bun:test";
import { cleanUrls, llmsTxt, sitemapPresent } from "../src/checks/discovery";
import { parseLlms } from "../src/resources/http";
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
  test("passes for a file that lists links", async () => {
    const f = await run(llmsTxt, context([llmsResource(true, { title: "Acme Docs", links: 3 })]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("Acme Docs");
    expect(f.evidence).toContain("3 links");
  });
  test("fails (warning) when published but listing no links", async () => {
    const f = await run(llmsTxt, context([llmsResource(true, { title: "Acme Docs", links: 0 })]));
    expect(f.passed).toBe(false);
    expect(f.severity).toBe("warning");
    expect(f.evidence).toContain("no links");
  });
  test("fails (info only) when it has links but no proper title", async () => {
    const f = await run(llmsTxt, context([llmsResource(true, { links: 3 })]));
    expect(f.passed).toBe(false);
    expect(f.severity).toBe("info");
    expect(f.evidence).toContain("no `# ` title");
  });
  test("fails (info) when absent", async () => {
    const f = await run(llmsTxt, context([llmsResource(false)]));
    expect(f.passed).toBe(false);
    expect(f.severity).toBe("info");
  });
});

describe("parseLlms", () => {
  test("reads the title and counts links in a spec-shaped file", () => {
    const raw = [
      "# Acme Docs",
      "",
      "> Everything about Acme.",
      "",
      "## Guides",
      "- [Start](https://acme.com/start): getting started",
      "- [API](https://acme.com/api)",
      "",
      "## Optional",
      "- [Changelog](https://acme.com/changelog)",
    ].join("\n");
    const r = parseLlms(raw);
    expect(r.title).toBe("Acme Docs");
    expect(r.links).toBe(3);
  });
  test("counts links with bracketed text and inline (non-bullet) links, and handles CRLF cleanly", () => {
    const r = parseLlms("# Docs\r\n- [A [beta] guide](https://a.co)\r\nSee also [pricing](https://b.co) today.\r\n");
    expect(r.title).toBe("Docs"); // no stray carriage return
    expect(r.links).toBe(2);
  });
  test("does not read an underlined (setext) title, so the check can flag it", () => {
    const r = parseLlms("Acme Docs\n=========\n\n- [Home](https://a.co)\n");
    expect(r.title).toBeUndefined();
    expect(r.links).toBe(1);
  });
  test("takes the title from the first content line, not a later heading", () => {
    const r = parseLlms("intro prose\n# Later Heading\n- [x](https://a.co)\n");
    expect(r.title).toBeUndefined();
    expect(r.links).toBe(1);
  });
  test("does not count image embeds as links (a banner-only stub still fails)", () => {
    expect(parseLlms("# Coming soon\n\n![banner](https://a.co/b.png)\n").links).toBe(0);
  });
  test("counts a link that carries a CommonMark title attribute", () => {
    expect(parseLlms('# Docs\n- [Start](https://a.co "Getting started")\n').links).toBe(1);
  });
  test("reports no links for a placeholder stub", () => {
    expect(parseLlms("# Coming soon\n\nCheck back later.\n").links).toBe(0);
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
