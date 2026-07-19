import { describe, expect, test } from "bun:test";
import { normalizeUrl } from "../src/url";

describe("normalizeUrl", () => {
  test("prepends https:// to a bare host", () => {
    expect(normalizeUrl("www.example.com")).toBe("https://www.example.com");
    expect(normalizeUrl("example.com")).toBe("https://example.com");
  });

  test("prepends https:// to a bare host with a path/port", () => {
    expect(normalizeUrl("example.com/blog/post")).toBe("https://example.com/blog/post");
    expect(normalizeUrl("localhost:3000")).toBe("https://localhost:3000");
  });

  test("leaves an explicit http:// scheme untouched (caller meant it)", () => {
    expect(normalizeUrl("http://example.com")).toBe("http://example.com");
  });

  test("leaves an explicit https:// scheme untouched", () => {
    expect(normalizeUrl("https://example.com/x")).toBe("https://example.com/x");
  });

  test("does not rewrite a non-web scheme", () => {
    expect(normalizeUrl("ftp://example.com")).toBe("ftp://example.com");
  });

  test("trims surrounding whitespace from a paste", () => {
    expect(normalizeUrl("  www.example.com  ")).toBe("https://www.example.com");
    expect(normalizeUrl("  https://example.com  ")).toBe("https://example.com");
  });
});
