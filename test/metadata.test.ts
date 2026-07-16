import { describe, expect, test } from "bun:test";
import { canonical, htmlLang, metaDescription, openGraph, title } from "../src/checks/metadata";
import { context, htmlResource, run } from "./helpers";

describe("meta.title", () => {
  test("passes with a reasonable title", async () => {
    const f = await run(title, context([htmlResource("<title>A perfectly reasonable page title</title>")]));
    expect(f.passed).toBe(true);
  });
  test("fails when missing", async () => {
    const f = await run(title, context([htmlResource("<html></html>")]));
    expect(f.passed).toBe(false);
  });
  test("fails when too short", async () => {
    const f = await run(title, context([htmlResource("<title>Hi</title>")]));
    expect(f.passed).toBe(false);
  });
});

describe("meta.description", () => {
  test("passes when present", async () => {
    const f = await run(
      metaDescription,
      context([htmlResource('<meta name="description" content="A summary of the page.">')]),
    );
    expect(f.passed).toBe(true);
  });
  test("fails when missing", async () => {
    const f = await run(metaDescription, context([htmlResource("<html></html>")]));
    expect(f.passed).toBe(false);
  });
});

describe("meta.canonical", () => {
  test("passes and reports self-consistency", async () => {
    const html = '<link rel="canonical" href="https://example.com/">';
    const f = await run(canonical, context([htmlResource(html, { finalUrl: "https://example.com/" })]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("self-consistent");
  });
  test("fails on a cross-URL canonical", async () => {
    const html = '<link rel="canonical" href="https://other.com/x">';
    const f = await run(canonical, context([htmlResource(html, { finalUrl: "https://example.com/" })]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("different URL");
  });
  test("fails when missing", async () => {
    const f = await run(canonical, context([htmlResource("<html></html>")]));
    expect(f.passed).toBe(false);
  });
});

describe("meta.html-lang", () => {
  test("passes when lang set", async () => {
    const f = await run(htmlLang, context([htmlResource('<html lang="de"></html>')]));
    expect(f.passed).toBe(true);
  });
  test("fails when absent", async () => {
    const f = await run(htmlLang, context([htmlResource("<html></html>")]));
    expect(f.passed).toBe(false);
  });
  test("reads lang from a full document with a doctype", async () => {
    const html = '<!doctype html><html lang="en-US"><head><title>t</title></head><body></body></html>';
    const f = await run(htmlLang, context([htmlResource(html)]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("en-US");
  });
  test("does not mistake xml:lang for a lang declaration", async () => {
    const f = await run(htmlLang, context([htmlResource('<html xml:lang="de"></html>')]));
    expect(f.passed).toBe(false);
  });
  test("does not mistake a data-*-lang attribute for a lang declaration", async () => {
    const f = await run(htmlLang, context([htmlResource('<html data-content-lang="zh"></html>')]));
    expect(f.passed).toBe(false);
  });
});

describe("meta.open-graph", () => {
  test("passes when all core tags present", async () => {
    const html = `
      <meta property="og:title" content="t">
      <meta property="og:description" content="d">
      <meta property="og:image" content="https://example.com/i.png">
      <meta property="og:type" content="website">`;
    const f = await run(openGraph, context([htmlResource(html)]));
    expect(f.passed).toBe(true);
  });
  test("fails and lists missing", async () => {
    const f = await run(openGraph, context([htmlResource('<meta property="og:title" content="t">')]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("og:image");
  });
});
