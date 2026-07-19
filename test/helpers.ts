import robotsParser from "robots-parser";
import type { Check, CheckContext, Finding, Resource, Target } from "../src/types";
import { bundle } from "../src/resources/provider";
import type {
  HeadersValue,
  HtmlValue,
  LlmsValue,
  RobotsValue,
  SitemapValue,
} from "../src/resources/http";

const AT = "2026-01-01T00:00:00.000Z";
const DEFAULT_URL = "https://example.com/";

export function htmlResource(
  raw: string,
  opts: { status?: number; finalUrl?: string; url?: string } = {},
): Resource<HtmlValue> {
  const url = opts.url ?? DEFAULT_URL;
  const status = opts.status ?? 200;
  return {
    kind: "html",
    url,
    ok: true,
    status,
    value: { raw, status, finalUrl: opts.finalUrl ?? url, contentType: "text/html" },
    fetchedAt: AT,
  };
}

export function failedHtmlResource(error = "fetch failed"): Resource<HtmlValue> {
  return { kind: "html", url: DEFAULT_URL, ok: false, value: null, error, fetchedAt: AT };
}

export function headersResource(
  headers: Record<string, string>,
  status = 200,
): Resource<HeadersValue> {
  return { kind: "headers", url: DEFAULT_URL, ok: true, status, value: { status, headers }, fetchedAt: AT };
}

export function robotsResource(
  raw: string,
  opts: { url?: string } = {},
): Resource<RobotsValue> {
  const robotsUrl = `${new URL(opts.url ?? DEFAULT_URL).origin}/robots.txt`;
  return {
    kind: "robotsTxt",
    url: robotsUrl,
    ok: true,
    status: 200,
    value: { raw, present: raw.trim().length > 0, robots: robotsParser(robotsUrl, raw) },
    fetchedAt: AT,
  };
}

export function failedRobotsResource(error = "network error"): Resource<RobotsValue> {
  const robotsUrl = `${new URL(DEFAULT_URL).origin}/robots.txt`;
  return { kind: "robotsTxt", url: robotsUrl, ok: false, value: null, error, fetchedAt: AT };
}

export function missingRobotsResource(): Resource<RobotsValue> {
  const robotsUrl = `${new URL(DEFAULT_URL).origin}/robots.txt`;
  return {
    kind: "robotsTxt",
    url: robotsUrl,
    ok: true,
    status: 404,
    value: { raw: "", present: false, robots: robotsParser(robotsUrl, "") },
    fetchedAt: AT,
  };
}

export function sitemapResource(value: Partial<SitemapValue> = {}): Resource<SitemapValue> {
  const url = value.url ?? `${new URL(DEFAULT_URL).origin}/sitemap.xml`;
  return {
    kind: "sitemapXml",
    url,
    ok: true,
    status: value.status ?? 200,
    value: {
      url,
      status: value.status ?? 200,
      present: value.present ?? true,
      isIndex: value.isIndex ?? false,
      entryCount: value.entryCount ?? 5,
    },
    fetchedAt: AT,
  };
}

export function llmsResource(
  present: boolean,
  value: Partial<Omit<LlmsValue, "status" | "present">> = {},
): Resource<LlmsValue> {
  const url = `${new URL(DEFAULT_URL).origin}/llms.txt`;
  const status = present ? 200 : 404;
  return {
    kind: "llmsTxt",
    url,
    ok: true,
    status,
    value: { status, present, links: 0, ...value },
    fetchedAt: AT,
  };
}

export function context(
  resources: Resource[],
  target: Target = { url: DEFAULT_URL },
): CheckContext {
  return { target, resources: bundle(resources) };
}

/** Run a check and return its single Finding (the common case). */
export async function run(check: Check, ctx: CheckContext): Promise<Finding> {
  const findings = await check.run(ctx);
  if (findings.length !== 1) {
    throw new Error(`expected 1 finding from ${check.id}, got ${findings.length}`);
  }
  return findings[0]!;
}
