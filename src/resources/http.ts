import { NodeType, parse } from "node-html-parser";
import type { HTMLElement, Node, TextNode } from "node-html-parser";
import robotsParser from "robots-parser";
import type { Resource, ResourceKind, Target } from "../types";
import type { ResourceProvider } from "./provider";

const USER_AGENT = "geo-auditor (+https://github.com/maidevberlin/geo-auditor)";
const TIMEOUT_MS = 15_000;

/** Parsed robots ruleset, produced once per origin. */
export type Robots = ReturnType<typeof robotsParser>;

/** The fetched page. `raw` is preserved verbatim for the future raw-vs-rendered diff. */
export interface HtmlValue {
  readonly raw: string;
  readonly status: number;
  /** URL after redirects — the page's real identity. */
  readonly finalUrl: string;
  readonly contentType: string | null;
}

export interface HeadersValue {
  readonly status: number;
  /** Lower-cased header names. */
  readonly headers: Readonly<Record<string, string>>;
}

export interface RobotsValue {
  readonly raw: string;
  readonly present: boolean;
  readonly robots: Robots;
}

export interface SitemapValue {
  /** URL actually fetched (from robots' Sitemap: line when present, else /sitemap.xml). */
  readonly url: string;
  readonly status: number;
  readonly present: boolean;
  readonly isIndex: boolean;
  /** Count of <loc> entries (child sitemaps or page URLs). */
  readonly entryCount: number;
}

export interface LlmsValue {
  readonly status: number;
  readonly present: boolean;
  /** ATX `# ` title on the first content line, if any (llmstxt.org). */
  readonly title?: string;
  /** Count of Markdown links. Zero means the file maps nothing. */
  readonly links: number;
}

/**
 * Read the two things worth auditing about an llms.txt (llmstxt.org): does it
 * carry a clear title, and does it actually link to any content. This is a
 * quality audit, deliberately stricter than "valid Markdown" — so it's a short
 * line scan, not a Markdown parser (a parser would, for instance, happily accept
 * an underlined "setext" title we want to flag as ambiguous for machines):
 *   - `title` is the first content line only if it's an ATX `# ` heading. A
 *     setext (underlined) or missing title yields undefined — the check warns.
 *   - `links` counts the reliable `](url)` signature anywhere, so bracket-nested
 *     link text (`[a [b]](url)`), inline (non-list) links, and links carrying a
 *     `(url "title")` all count; image embeds (`![alt](url)`) are excluded. Example
 *     links inside code fences count too, but that only nudges the reported
 *     number — it can't turn a real file into a "no links" failure.
 */
export function parseLlms(raw: string): { title?: string; links: number } {
  let title: string | undefined;
  let links = 0;
  let sawContent = false;
  // Strip a leading BOM some editors prepend, so it can't hide the `# ` title.
  const body = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  for (const line of body.split(/\r?\n/)) {
    if (!sawContent && line.trim() !== "") {
      sawContent = true;
      title = line.match(/^#\s+(.+?)\s*$/)?.[1];
    }
    // Count content links by their `](url)` signature. Drop image embeds first —
    // `![alt](url)` carries the same signature but isn't a content link — and
    // allow an optional CommonMark title, `](url "title")`.
    const noImages = line.replace(/!\[[^\]]*\]\([^)]*\)/g, "");
    links += (noImages.match(/\]\([^\s)]+[^)]*\)/g) ?? []).length;
  }
  return { title, links };
}

// Parse each HTML Resource at most once, shared across every Check that reads it.
const docCache = new WeakMap<Resource<HtmlValue>, HTMLElement>();

/** Queryable DOM for an HTML Resource, parsed once and memoised. */
export function getDocument(res: Resource<HtmlValue> | undefined): HTMLElement | null {
  if (!res?.ok || !res.value) return null;
  const cached = docCache.get(res);
  if (cached) return cached;
  const root = parse(res.value.raw);
  docCache.set(res, root);
  return root;
}

const NON_TEXT_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);

function collectText(node: Node, out: string[], exclude?: ReadonlySet<string>): void {
  for (const child of node.childNodes) {
    if (child.nodeType === NodeType.TEXT_NODE) {
      out.push((child as TextNode).text);
    } else if (child.nodeType === NodeType.ELEMENT_NODE) {
      const el = child as HTMLElement;
      const tag = el.tagName ?? "";
      if (NON_TEXT_TAGS.has(tag) || exclude?.has(tag)) continue;
      collectText(el, out, exclude);
    }
  }
}

/**
 * Visible text of a parsed page: script/style/etc. skipped and separate elements
 * joined by whitespace. Walks the (already-parsed, cached) DOM — node-html-parser's
 * `textContent` concatenates adjacent elements with no separator, which would
 * merge distinct words and undercount. Pass `excludeTags` (upper-case tag names)
 * to drop whole subtrees too, e.g. chrome landmarks when measuring body content.
 */
export function visibleText(root: HTMLElement, excludeTags?: ReadonlySet<string>): string {
  const parts: string[] = [];
  collectText(root, parts, excludeTags);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function nowIso(): string {
  return new Date().toISOString();
}

/** A body that begins as an HTML document — used to reject SPA fallbacks served for text files. */
function isHtmlBody(raw: string): boolean {
  return /^\s*<(?:!doctype|html)\b/i.test(raw);
}

/**
 * Fetches Resources over HTTP — raw HTML first, no rendering. One page GET
 * yields both `html` and `headers`. robots.txt, sitemap.xml and llms.txt are
 * each fetched once per origin and cached for the life of the provider, so a
 * crawl reuses them without refetching. Every fetch resolves against the page's
 * final origin (after redirects), not the input host.
 */
export class HttpResourceProvider implements ResourceProvider {
  readonly name = "http";
  private readonly robotsByOrigin = new Map<string, Resource<RobotsValue>>();
  private readonly sitemapByOrigin = new Map<string, Resource<SitemapValue>>();
  private readonly llmsByOrigin = new Map<string, Resource<LlmsValue>>();

  async fetch(target: Target, kinds: readonly ResourceKind[]): Promise<Resource[]> {
    const want = new Set(kinds);
    const out: Resource[] = [];

    // Follow the page's redirects first so origin files resolve against the
    // origin the page actually lives on (e.g. apex -> www), not the input host.
    let effectiveUrl = target.url;
    if (want.has("html") || want.has("headers")) {
      const { html, headers } = await this.fetchPage(target.url);
      if (html.ok && html.value) effectiveUrl = html.value.finalUrl;
      if (want.has("html")) out.push(html);
      if (want.has("headers")) out.push(headers);
    }

    let robots: Resource<RobotsValue> | undefined;
    if (want.has("robotsTxt")) {
      robots = await this.fetchRobots(effectiveUrl);
      out.push(robots);
    }
    if (want.has("sitemapXml")) {
      // Prefer the sitemap robots.txt declares; fall back to the well-known path.
      const declared = robots?.value?.robots.getSitemaps() ?? [];
      const sitemapUrl = declared[0] ?? `${new URL(effectiveUrl).origin}/sitemap.xml`;
      out.push(await this.fetchSitemap(sitemapUrl, effectiveUrl));
    }
    if (want.has("llmsTxt")) {
      out.push(await this.fetchLlms(effectiveUrl));
    }
    return out;
  }

  private async fetchPage(
    url: string,
  ): Promise<{ html: Resource<HtmlValue>; headers: Resource<HeadersValue> }> {
    const fetchedAt = nowIso();
    try {
      const res = await fetch(url, {
        redirect: "follow",
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const raw = await res.text();
      const headers: Record<string, string> = {};
      res.headers.forEach((v, k) => {
        headers[k.toLowerCase()] = v;
      });
      const status = res.status;
      return {
        html: {
          kind: "html",
          url,
          ok: true,
          status,
          value: {
            raw,
            status,
            finalUrl: res.url || url,
            contentType: headers["content-type"] ?? null,
          },
          fetchedAt,
        },
        headers: {
          kind: "headers",
          url,
          ok: true,
          status,
          value: { status, headers },
          fetchedAt,
        },
      };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      return {
        html: { kind: "html", url, ok: false, value: null, error, fetchedAt },
        headers: { kind: "headers", url, ok: false, value: null, error, fetchedAt },
      };
    }
  }

  /** GET a text file. Network failure -> ok:false; non-200 -> ok:true with empty body. */
  private async fetchText(
    url: string,
  ): Promise<{ ok: boolean; status: number; raw: string; error?: string }> {
    try {
      const res = await fetch(url, {
        redirect: "follow",
        headers: { "user-agent": USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return { ok: true, status: res.status, raw: res.status === 200 ? await res.text() : "" };
    } catch (e) {
      return { ok: false, status: 0, raw: "", error: e instanceof Error ? e.message : String(e) };
    }
  }

  private async fetchRobots(pageUrl: string): Promise<Resource<RobotsValue>> {
    const origin = new URL(pageUrl).origin;
    const cached = this.robotsByOrigin.get(origin);
    if (cached) return cached;

    const robotsUrl = `${origin}/robots.txt`;
    const fetchedAt = nowIso();
    const f = await this.fetchText(robotsUrl);
    let resource: Resource<RobotsValue>;
    if (!f.ok) {
      resource = { kind: "robotsTxt", url: robotsUrl, ok: false, value: null, error: f.error, fetchedAt };
    } else {
      // An SPA that serves index.html for unknown paths is not a robots.txt.
      const raw = isHtmlBody(f.raw) ? "" : f.raw;
      const present = f.status === 200 && raw.trim().length > 0;
      resource = {
        kind: "robotsTxt",
        url: robotsUrl,
        ok: true,
        status: f.status,
        value: { raw, present, robots: robotsParser(robotsUrl, raw) },
        fetchedAt,
      };
    }
    this.robotsByOrigin.set(origin, resource);
    return resource;
  }

  private async fetchSitemap(
    sitemapUrl: string,
    pageUrl: string,
  ): Promise<Resource<SitemapValue>> {
    const origin = new URL(pageUrl).origin;
    const cached = this.sitemapByOrigin.get(origin);
    if (cached) return cached;

    const fetchedAt = nowIso();
    const f = await this.fetchText(sitemapUrl);
    let resource: Resource<SitemapValue>;
    if (!f.ok) {
      resource = { kind: "sitemapXml", url: sitemapUrl, ok: false, value: null, error: f.error, fetchedAt };
    } else {
      const isXml = /<(?:urlset|sitemapindex)[\s>]/i.test(f.raw);
      const isIndex = /<sitemapindex[\s>]/i.test(f.raw);
      // For an index, entries are child <sitemap> elements; for a urlset, page <url>s.
      const tag = isIndex ? /<sitemap[\s>]/gi : /<url[\s>]/gi;
      const entryCount = (f.raw.match(tag) ?? []).length;
      resource = {
        kind: "sitemapXml",
        url: sitemapUrl,
        ok: true,
        status: f.status,
        value: { url: sitemapUrl, status: f.status, present: f.status === 200 && isXml, isIndex, entryCount },
        fetchedAt,
      };
    }
    this.sitemapByOrigin.set(origin, resource);
    return resource;
  }

  private async fetchLlms(pageUrl: string): Promise<Resource<LlmsValue>> {
    const origin = new URL(pageUrl).origin;
    const cached = this.llmsByOrigin.get(origin);
    if (cached) return cached;

    const llmsUrl = `${origin}/llms.txt`;
    const fetchedAt = nowIso();
    const f = await this.fetchText(llmsUrl);
    let resource: Resource<LlmsValue>;
    if (!f.ok) {
      resource = { kind: "llmsTxt", url: llmsUrl, ok: false, value: null, error: f.error, fetchedAt };
    } else {
      const present = f.status === 200 && f.raw.trim().length > 0 && !isHtmlBody(f.raw);
      const parsed = present ? parseLlms(f.raw) : { links: 0 };
      resource = {
        kind: "llmsTxt",
        url: llmsUrl,
        ok: true,
        status: f.status,
        value: { status: f.status, present, ...parsed },
        fetchedAt,
      };
    }
    this.llmsByOrigin.set(origin, resource);
    return resource;
  }
}
