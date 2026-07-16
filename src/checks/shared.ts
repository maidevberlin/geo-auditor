import type { HTMLElement } from "node-html-parser";
import type { Severity } from "../types";
import type { Verdict } from "./define";

/** Content of the first <meta name="..."> matching `name` (case-insensitive). */
export function metaContent(root: HTMLElement, name: string): string | undefined {
  return root
    .querySelectorAll("meta")
    .find((m) => (m.getAttribute("name") ?? "").toLowerCase() === name)
    ?.getAttribute("content")
    ?.trim();
}

/** Content of the first <meta property="..."> matching `property` (e.g. Open Graph). */
export function metaProperty(root: HTMLElement, property: string): string | undefined {
  return root
    .querySelectorAll("meta")
    .find((m) => (m.getAttribute("property") ?? "").toLowerCase() === property)
    ?.getAttribute("content")
    ?.trim();
}

/** Standard verdict for "the page itself could not be fetched", at the check's own severity. */
export function unfetched(severity: Severity, what: string): Verdict {
  return {
    passed: false,
    severity,
    evidence: "Page could not be fetched.",
    fix: {
      what,
      why: "There is nothing to inspect if the page does not load.",
      how: "Ensure the URL responds with HTTP 200 and an HTML body.",
    },
  };
}
