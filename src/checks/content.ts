import { defineCheck } from "./define";
import { unfetched } from "./shared";
import { getDocument, visibleText } from "../resources/http";
import type { HtmlValue } from "../resources/http";

/** Minimum words of real text in the raw HTML before we call it substantive. */
const MIN_WORDS = 100;

/**
 * Real text is present in the raw (unrendered) HTML. If the body is near-empty
 * until JavaScript runs, AI crawlers that read raw HTML see nothing.
 */
export const textPresent = defineCheck({
  id: "content.text-present",
  scope: "page",
  category: "content-ingestibility",
  requires: ["html"],
  evaluate({ resources }) {
    const root = getDocument(resources.get<HtmlValue>("html"));
    if (!root) return unfetched("critical", "Make the page return HTML content.");

    // Measure the main content when a landmark exists, so a page whose real
    // content is empty until JS runs can't clear the bar on nav/footer boilerplate.
    const landmarks = root.querySelectorAll("main, article");
    const scoped = landmarks.length > 0;
    const text = scoped
      ? landmarks.map((el) => visibleText(el)).join(" ").replace(/\s+/g, " ").trim()
      : visibleText(root);
    const where = scoped ? "within <main>/<article>" : "in the raw HTML";
    const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
    if (words >= MIN_WORDS) {
      return {
        passed: true,
        severity: "critical",
        evidence: `${words} words of text present ${where}.`,
      };
    }
    return {
      passed: false,
      severity: "critical",
      evidence: `Only ${words} words of text ${where} — content is likely rendered by JavaScript and invisible to AI crawlers.`,
      fix: {
        what: "Serve the main content in the initial HTML response.",
        why: "Most AI crawlers read raw HTML and do not run JavaScript, so client-rendered content is invisible to them.",
        how: "Server-side render or pre-render the primary content so it is in the HTML the server returns.",
      },
    };
  },
});

/** Main content sits in a semantic <main> or <article> landmark. */
export const mainContent = defineCheck({
  id: "content.semantic-main",
  scope: "page",
  category: "content-ingestibility",
  requires: ["html"],
  evaluate({ resources }) {
    const root = getDocument(resources.get<HtmlValue>("html"));
    if (!root) return unfetched("warning", "Serve the page so its structure can be read.");
    const landmarks = root.querySelectorAll("main, article");
    if (landmarks.length > 0) {
      return {
        passed: true,
        severity: "warning",
        evidence: `Main content in a semantic landmark (<${landmarks[0]!.tagName.toLowerCase()}>).`,
      };
    }
    return {
      passed: false,
      severity: "warning",
      evidence: "No <main> or <article> landmark.",
      fix: {
        what: "Wrap the primary content in <main> or <article>.",
        why: "Semantic landmarks tell engines which part of the page is the content versus chrome.",
        how: "Move the core content into a <main> (page) or <article> (self-contained item) element.",
      },
    };
  },
});
