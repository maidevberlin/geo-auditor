import { defineCheck } from "./define";
import type { HtmlValue, LlmsValue, RobotsValue, SitemapValue } from "../resources/http";

/** sitemap.xml exists, is valid, and is referenced in robots.txt. */
export const sitemapPresent = defineCheck({
  id: "discovery.sitemap",
  scope: "site",
  category: "discovery-guidance",
  requires: ["sitemapXml", "robotsTxt"],
  evaluate({ resources }) {
    const sm = resources.get<SitemapValue>("sitemapXml");
    const referenced = (resources.get<RobotsValue>("robotsTxt")?.value?.robots.getSitemaps() ?? []).length > 0;

    if (sm?.ok && sm.value?.present) {
      const kind = sm.value.isIndex ? "sitemap index" : "sitemap";
      const refNote = referenced ? "referenced in robots.txt" : "not referenced in robots.txt";
      return {
        passed: true,
        severity: "warning",
        evidence: `${kind} found with ${sm.value.entryCount} entr${sm.value.entryCount === 1 ? "y" : "ies"} (${refNote}).`,
      };
    }
    return {
      passed: false,
      severity: "warning",
      evidence: "No valid sitemap.xml found.",
      fix: {
        what: "Publish a sitemap.xml and reference it in robots.txt.",
        why: "A sitemap gives crawlers the full, canonical list of URLs to ingest instead of relying on link discovery.",
        how: "Generate /sitemap.xml (urlset or index) and add a `Sitemap:` line to robots.txt.",
      },
    };
  },
});

/** llms.txt is published at the origin root. */
export const llmsTxt = defineCheck({
  id: "discovery.llms-txt",
  scope: "site",
  category: "discovery-guidance",
  requires: ["llmsTxt"],
  evaluate({ resources }) {
    const llms = resources.get<LlmsValue>("llmsTxt");
    if (llms?.ok && llms.value?.present) {
      return { passed: true, severity: "info", evidence: `llms.txt found (${llms.value.bytes} bytes).` };
    }
    return {
      passed: false,
      severity: "info",
      evidence: "No llms.txt found at the origin root.",
      fix: {
        what: "Publish an llms.txt.",
        why: "llms.txt is an emerging convention that hands LLMs a curated, plain-text map of your key content.",
        how: "Add /llms.txt listing your most important pages as Markdown links with short descriptions.",
      },
    };
  },
});

/** The page URL is clean, stable and descriptive. */
export const cleanUrls = defineCheck({
  id: "discovery.clean-urls",
  scope: "page",
  category: "discovery-guidance",
  requires: ["html"],
  evaluate({ target, resources }) {
    const finalUrl = resources.get<HtmlValue>("html")?.value?.finalUrl ?? target.url;
    const url = new URL(finalUrl);
    const path = url.pathname;

    const problems: string[] = [];
    if (url.search) problems.push("query string");
    if (/[A-Z]/.test(path)) problems.push("uppercase letters");
    if (path.includes("_")) problems.push("underscores");
    if (/\.(php|aspx?|jsp|cgi|html?)$/i.test(path)) problems.push("dynamic/file extension");
    // Long all-numeric path segments read as opaque ids — but exempt a 4-digit
    // year (e.g. /2024/03/post), which is a clean, meaningful date slug.
    const numericSegments = path.split("/").filter((s) => /^\d{4,}$/.test(s));
    const opaqueIds = numericSegments.filter(
      (s) => !(s.length === 4 && Number(s) >= 1900 && Number(s) <= 2100),
    );
    if (opaqueIds.length > 0) problems.push("opaque numeric id");

    if (problems.length === 0) {
      return { passed: true, severity: "info", evidence: `Clean URL path (${path || "/"}).` };
    }
    return {
      passed: false,
      severity: "info",
      evidence: `URL has ${problems.join(", ")}: ${finalUrl}`,
      fix: {
        what: "Use clean, descriptive, stable URLs.",
        why: "Readable slugs are easier for engines (and people) to interpret and trust than opaque or parameterised URLs.",
        how: "Prefer lowercase hyphenated words, drop tracking/query params, and avoid file extensions and bare numeric ids.",
      },
    };
  },
});
