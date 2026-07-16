import type { HTMLElement } from "node-html-parser";
import { defineCheck } from "./define";
import { metaContent, metaProperty, unfetched } from "./shared";
import { getDocument } from "../resources/http";
import type { HtmlValue } from "../resources/http";

/** Compare two URLs ignoring a trailing slash and the fragment. */
function sameUrl(a: string, b: string): boolean {
  const norm = (u: string) => {
    try {
      const url = new URL(u);
      url.hash = "";
      return url.toString().replace(/\/$/, "");
    } catch {
      return u.replace(/\/$/, "");
    }
  };
  return norm(a) === norm(b);
}

/** <title> present and a reasonable length. */
export const title = defineCheck({
  id: "meta.title",
  scope: "page",
  category: "metadata-identity",
  requires: ["html"],
  evaluate({ resources }) {
    const root = getDocument(resources.get<HtmlValue>("html"));
    const title = root?.querySelector("title")?.textContent?.trim() ?? "";
    if (!title) {
      return {
        passed: false,
        severity: "warning",
        evidence: "No <title> element.",
        fix: {
          what: "Add a descriptive <title>.",
          why: "The title is the strongest short summary an engine has for the page.",
          how: "Add a <title> of roughly 10–70 characters describing the page.",
        },
      };
    }
    if (title.length < 10 || title.length > 70) {
      return {
        passed: false,
        severity: "warning",
        evidence: `<title> is ${title.length} chars: "${title}".`,
        fix: {
          what: "Tighten the <title> to roughly 10–70 characters.",
          why: "Very short titles carry little meaning; very long ones get truncated.",
          how: "Rewrite the title to a concise, specific description of the page.",
        },
      };
    }
    return { passed: true, severity: "warning", evidence: `<title> present (${title.length} chars).` };
  },
});

/** Meta description present. */
export const metaDescription = defineCheck({
  id: "meta.description",
  scope: "page",
  category: "metadata-identity",
  requires: ["html"],
  evaluate({ resources }) {
    const root = getDocument(resources.get<HtmlValue>("html"));
    const description = root ? metaContent(root, "description") : undefined;
    if (description) {
      return {
        passed: true,
        severity: "warning",
        evidence: `Meta description present (${description.length} chars).`,
      };
    }
    return {
      passed: false,
      severity: "warning",
      evidence: "No meta description.",
      fix: {
        what: "Add a meta description.",
        why: "Engines use it as a ready-made summary of the page.",
        how: 'Add <meta name="description" content="..."> with a one-to-two sentence summary.',
      },
    };
  },
});

/** Canonical URL present and self-consistent with the page's own URL. */
export const canonical = defineCheck({
  id: "meta.canonical",
  scope: "page",
  category: "metadata-identity",
  requires: ["html"],
  evaluate({ target, resources }) {
    const html = resources.get<HtmlValue>("html");
    const root = getDocument(html);
    const href = root
      ?.querySelectorAll("link")
      .find((l) => (l.getAttribute("rel") ?? "").toLowerCase() === "canonical")
      ?.getAttribute("href")
      ?.trim();
    if (!href) {
      return {
        passed: false,
        severity: "warning",
        evidence: "No canonical link.",
        fix: {
          what: "Add a canonical link.",
          why: "Without it, engines may treat parameter/duplicate variants as separate pages and split ranking signals.",
          how: '<link rel="canonical" href="…"> pointing at this page\'s preferred URL.',
        },
      };
    }
    const finalUrl = html?.value?.finalUrl ?? target.url;
    const resolved = (() => {
      try {
        return new URL(href, finalUrl).toString();
      } catch {
        return href;
      }
    })();
    if (sameUrl(resolved, finalUrl)) {
      return { passed: true, severity: "warning", evidence: `Canonical present and self-consistent (${resolved}).` };
    }
    return {
      passed: false,
      severity: "warning",
      evidence: `Canonical points to a different URL: ${resolved} (page is ${finalUrl}).`,
      fix: {
        what: "Point the canonical at this page's own URL, or confirm the cross-URL canonical is intended.",
        why: "A canonical to another URL tells engines to index that one instead of this page — de-indexing it if unintended.",
        how: "Set rel=canonical to the page's own preferred URL unless you are deliberately consolidating to another.",
      },
    };
  },
});

/**
 * Read the `lang` attribute of the document's <html> element. Robust to how the
 * parser roots the tree: the parsed root may itself be the <html> element, or
 * contain it. Falls back to reading the opening <html> tag from the raw HTML so
 * a parser quirk can't produce a false "no lang".
 */
function documentLang(root: HTMLElement, raw: string): string | undefined {
  const el =
    (root.tagName ?? "").toLowerCase() === "html" ? root : (root.querySelector("html") ?? null);
  const domLang = el?.getAttribute("lang")?.trim();
  if (domLang) return domLang;
  const m = raw.match(/<html\b[^>]*\blang\s*=\s*["']?([a-zA-Z][a-zA-Z-]*)/i);
  return m?.[1]?.trim() || undefined;
}

/** The document language is declared. */
export const htmlLang = defineCheck({
  id: "meta.html-lang",
  scope: "page",
  category: "metadata-identity",
  requires: ["html"],
  evaluate({ resources }) {
    const html = resources.get<HtmlValue>("html");
    const root = getDocument(html);
    if (!root) return unfetched("info", "Serve the page so its language declaration can be read.");
    const lang = documentLang(root, html?.value?.raw ?? "");
    if (lang) {
      return { passed: true, severity: "info", evidence: `Document language declared (lang="${lang}").` };
    }
    return {
      passed: false,
      severity: "info",
      evidence: "No lang attribute on <html>.",
      fix: {
        what: "Declare the document language.",
        why: "Language helps engines route and present the content to the right audience.",
        how: 'Set <html lang="…"> (e.g. lang="de" or lang="en").',
      },
    };
  },
});

/** Core Open Graph tags are present. */
export const openGraph = defineCheck({
  id: "meta.open-graph",
  scope: "page",
  category: "metadata-identity",
  requires: ["html"],
  evaluate({ resources }) {
    const root = getDocument(resources.get<HtmlValue>("html"));
    if (!root) return unfetched("info", "Serve the page so its Open Graph tags can be read.");

    const wanted = ["og:title", "og:description", "og:image", "og:type"] as const;
    const present = wanted.filter((p) => metaProperty(root, p) !== undefined);
    const missing = wanted.filter((p) => !present.includes(p));
    if (missing.length === 0) {
      return { passed: true, severity: "info", evidence: "All core Open Graph tags present." };
    }
    return {
      passed: false,
      severity: "info",
      evidence: present.length
        ? `Open Graph present: ${present.join(", ")}; missing: ${missing.join(", ")}.`
        : "No Open Graph tags.",
      fix: {
        what: `Add the missing Open Graph tags: ${missing.join(", ")}.`,
        why: "Open Graph gives engines and social/answer surfaces a titled, described, illustrated summary.",
        how: 'Add <meta property="og:title|og:description|og:image|og:type" content="…"> to the <head>.',
      },
    };
  },
});
