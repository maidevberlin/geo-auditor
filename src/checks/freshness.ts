import { defineCheck } from "./define";
import { metaContent, metaProperty, unfetched } from "./shared";
import { getDocument } from "../resources/http";
import type { HeadersValue, HtmlValue } from "../resources/http";
import { readJsonLd } from "./structured-data";

/** Domains that signal a real, verifiable entity behind the content. */
const AUTHORITATIVE = [
  "wikipedia.org",
  "wikidata.org",
  "linkedin.com",
  "crunchbase.com",
  "github.com",
  "twitter.com",
  "x.com",
  "facebook.com",
];

/** True if `url`'s host is, or is a subdomain of, `domain`. Avoids substring false positives. */
function hostMatches(url: string, domain: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}

/** A visible/declared published or updated date exists. */
export const dates = defineCheck({
  id: "freshness.dates",
  scope: "page",
  category: "freshness-trust",
  requires: ["html"],
  evaluate({ resources }) {
    const doc = getDocument(resources.get<HtmlValue>("html"));
    if (!doc) return unfetched("info", "Serve the page so its freshness signals can be read.");

    const sources: string[] = [];
    const { nodes } = readJsonLd(doc);
    if (nodes.some((n) => n["datePublished"] || n["dateModified"])) sources.push("JSON-LD date");
    if (metaProperty(doc, "article:published_time") || metaProperty(doc, "article:modified_time")) {
      sources.push("article:*_time");
    }
    if (doc.querySelectorAll("time").some((t) => t.getAttribute("datetime"))) sources.push("<time datetime>");

    if (sources.length > 0) {
      return { passed: true, severity: "info", evidence: `Date present via ${sources.join(", ")}.` };
    }
    return {
      passed: false,
      severity: "info",
      evidence: "No published or updated date found.",
      fix: {
        what: "Expose a published/updated date.",
        why: "Engines favour and label content they can date; undated pages read as stale.",
        how: "Add datePublished/dateModified to JSON-LD, or a <time datetime> element in the page.",
      },
    };
  },
});

/** Author / entity attribution is declared. */
export const author = defineCheck({
  id: "freshness.author",
  scope: "page",
  category: "freshness-trust",
  requires: ["html"],
  evaluate({ resources }) {
    const doc = getDocument(resources.get<HtmlValue>("html"));
    if (!doc) return unfetched("info", "Serve the page so its attribution can be read.");

    const sources: string[] = [];
    const { nodes } = readJsonLd(doc);
    if (nodes.some((n) => n["author"] || n["publisher"])) sources.push("JSON-LD author/publisher");
    if (metaContent(doc, "author")) sources.push('meta[name="author"]');
    const hasRelAuthor = doc
      .querySelectorAll("a, link")
      .some((el) => (el.getAttribute("rel") ?? "").toLowerCase().split(/\s+/).includes("author"));
    if (hasRelAuthor) sources.push("rel=author");

    if (sources.length > 0) {
      return { passed: true, severity: "info", evidence: `Attribution via ${sources.join(", ")}.` };
    }
    return {
      passed: false,
      severity: "info",
      evidence: "No author or publisher attribution found.",
      fix: {
        what: "Attribute the content to an author or organisation.",
        why: "Attribution is a trust signal engines weigh when deciding what to cite.",
        how: "Add an author/publisher to JSON-LD, or a <meta name=\"author\"> tag.",
      },
    };
  },
});

/** sameAs links point to authoritative external profiles. */
export const sameAs = defineCheck({
  id: "freshness.same-as",
  scope: "page",
  category: "freshness-trust",
  requires: ["html"],
  evaluate({ resources }) {
    const doc = getDocument(resources.get<HtmlValue>("html"));
    if (!doc) return unfetched("info", "Serve the page so its sameAs links can be read.");

    const links = new Set<string>();
    for (const node of readJsonLd(doc).nodes) {
      const s = node["sameAs"];
      if (typeof s === "string") links.add(s);
      else if (Array.isArray(s)) for (const x of s) if (typeof x === "string") links.add(x);
    }
    const domains = [...new Set(AUTHORITATIVE.filter((d) => [...links].some((u) => hostMatches(u, d))))];
    if (domains.length > 0) {
      return { passed: true, severity: "info", evidence: `sameAs links to ${domains.join(", ")}.` };
    }
    return {
      passed: false,
      severity: "info",
      evidence: links.size
        ? "sameAs present but none point to an authoritative profile."
        : "No sameAs links to authoritative profiles.",
      fix: {
        what: "Link the entity to authoritative profiles via sameAs.",
        why: "sameAs to Wikipedia/LinkedIn/Crunchbase lets engines resolve you to a known entity.",
        how: "Add a sameAs array to the Organization/Person JSON-LD listing those profile URLs.",
      },
    };
  },
});

/** The server declares a Last-Modified date. */
export const lastModified = defineCheck({
  id: "freshness.last-modified",
  scope: "page",
  category: "freshness-trust",
  requires: ["headers"],
  evaluate({ resources }) {
    const lm = resources.get<HeadersValue>("headers")?.value?.headers["last-modified"];
    if (lm) {
      return { passed: true, severity: "info", evidence: `Last-Modified: ${lm}.` };
    }
    return {
      passed: false,
      severity: "info",
      evidence: "No Last-Modified header.",
      fix: {
        what: "Send a Last-Modified response header.",
        why: "Engines use it as a cheap freshness signal and to re-crawl efficiently.",
        how: "Configure the server/CDN to emit Last-Modified and honour conditional requests.",
      },
    };
  },
});
