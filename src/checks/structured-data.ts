import type { HTMLElement } from "node-html-parser";
import { defineCheck } from "./define";
import { unfetched } from "./shared";
import { getDocument } from "../resources/http";
import type { HtmlValue } from "../resources/http";

/** A JSON-LD node (object) plus everything reachable through `@graph`. */
export type JsonLdNode = Record<string, unknown>;

export interface JsonLd {
  /** Flattened entity objects, including `@graph` members. */
  readonly nodes: JsonLdNode[];
  readonly types: Set<string>;
  /** Total <script type="application/ld+json"> blocks seen. */
  readonly scriptCount: number;
  /** Blocks that failed to parse as JSON. */
  readonly invalid: number;
}

function* iterNodes(data: unknown): Iterable<JsonLdNode> {
  if (Array.isArray(data)) {
    for (const item of data) yield* iterNodes(item);
    return;
  }
  if (!data || typeof data !== "object") return;
  const obj = data as JsonLdNode;
  yield obj;
  if (Array.isArray(obj["@graph"])) {
    for (const item of obj["@graph"]) yield* iterNodes(item);
  }
}

function typesOf(node: JsonLdNode): string[] {
  const t = node["@type"];
  if (typeof t === "string") return [t];
  if (Array.isArray(t)) return t.filter((x): x is string => typeof x === "string");
  return [];
}

// Parse each page's JSON-LD once; the seven structured-data/freshness checks share it.
const jsonLdCache = new WeakMap<HTMLElement, JsonLd>();

/** Parse every JSON-LD block on the page once. Checks share this rather than re-parsing. */
export function readJsonLd(root: HTMLElement): JsonLd {
  const cached = jsonLdCache.get(root);
  if (cached) return cached;

  const scripts = root
    .querySelectorAll("script")
    .filter((s) => (s.getAttribute("type") ?? "").toLowerCase() === "application/ld+json");

  const nodes: JsonLdNode[] = [];
  const types = new Set<string>();
  let invalid = 0;
  for (const script of scripts) {
    try {
      // rawText, not textContent: crawlers do not HTML-decode <script> contents.
      for (const node of iterNodes(JSON.parse(script.rawText))) {
        nodes.push(node);
        for (const t of typesOf(node)) types.add(t);
      }
    } catch {
      invalid++;
    }
  }
  const result: JsonLd = { nodes, types, scriptCount: scripts.length, invalid };
  jsonLdCache.set(root, result);
  return result;
}

/** Schema.org types that identify the entity behind a site/page. */
const ENTITY_TYPES = new Set([
  "Organization",
  "Corporation",
  "LocalBusiness",
  "Person",
  "Product",
  "WebSite",
  "Brand",
]);

/** JSON-LD structured data is present and parses as valid JSON. */
export const jsonLd = defineCheck({
  id: "schema.json-ld",
  scope: "page",
  category: "structured-data",
  requires: ["html"],
  evaluate({ resources }) {
    const root = getDocument(resources.get<HtmlValue>("html"));
    if (!root) {
      return unfetched("warning", "Serve the page so its structured data can be read.");
    }
    const { scriptCount, invalid, types } = readJsonLd(root);
    if (scriptCount === 0) {
      return {
        passed: false,
        severity: "warning",
        evidence: "No JSON-LD structured data found.",
        fix: {
          what: "Add JSON-LD structured data.",
          why: "Structured data lets engines identify entities and facts without inferring them from prose.",
          how: 'Add a <script type="application/ld+json"> block describing the page (e.g. Organization, Article, Product).',
        },
      };
    }
    const valid = scriptCount - invalid;
    if (valid === 0) {
      return {
        passed: false,
        severity: "warning",
        evidence: `${scriptCount} JSON-LD block(s) present but none contains valid JSON.`,
        fix: {
          what: "Fix the JSON-LD so it parses.",
          why: "Malformed JSON-LD is silently discarded by engines, so the markup does nothing.",
          how: "Validate each block as JSON (no trailing commas, quoted keys) and re-test.",
        },
      };
    }
    const typeList = [...types];
    const typeNote = typeList.length ? ` (@type: ${typeList.join(", ")})` : "";
    const invalidNote = invalid ? `; ${invalid} invalid block(s) ignored` : "";
    return {
      passed: true,
      severity: "warning",
      evidence: `${valid} valid JSON-LD block(s)${typeNote}${invalidNote}.`,
    };
  },
});

/** A recognised entity schema (Organization/Person/Product/…) is present. */
export const entitySchema = defineCheck({
  id: "schema.entity",
  scope: "page",
  category: "structured-data",
  requires: ["html"],
  evaluate({ resources }) {
    const root = getDocument(resources.get<HtmlValue>("html"));
    if (!root) return unfetched("warning", "Serve the page so its structured data can be read.");
    const { types } = readJsonLd(root);
    const found = [...types].filter((t) => ENTITY_TYPES.has(t));
    if (found.length > 0) {
      return { passed: true, severity: "warning", evidence: `Entity schema present: ${found.join(", ")}.` };
    }
    return {
      passed: false,
      severity: "warning",
      evidence: "No entity schema (Organization, Person, Product, WebSite…) in JSON-LD.",
      fix: {
        what: "Describe the entity behind the site with schema.org markup.",
        why: "Answer engines build a knowledge graph from entity schema; without it they can't reliably attribute content to you.",
        how: "Add an Organization (or Person/Product) JSON-LD block with name, url and logo.",
      },
    };
  },
});

/** The primary entity carries the fields engines rely on (name, url, description, sameAs). */
export const schemaCompleteness = defineCheck({
  id: "schema.completeness",
  scope: "page",
  category: "structured-data",
  requires: ["html"],
  evaluate({ resources }) {
    const root = getDocument(resources.get<HtmlValue>("html"));
    if (!root) return unfetched("info", "Serve the page so its structured data can be read.");
    const { nodes } = readJsonLd(root);
    const entity = nodes.find((n) => typesOf(n).some((t) => ENTITY_TYPES.has(t)));
    if (!entity) {
      return {
        passed: false,
        severity: "info",
        evidence: "No entity schema to assess for completeness.",
        fix: {
          what: "Add an entity schema first, then fill in its key fields.",
          why: "Complete entity fields give engines unambiguous facts to cite.",
          how: "Add Organization/Person JSON-LD with name, url, description and sameAs.",
        },
      };
    }
    const wanted = ["name", "url", "description", "sameAs"] as const;
    const missing = wanted.filter((k) => entity[k] == null || entity[k] === "");
    if (missing.length === 0) {
      return { passed: true, severity: "info", evidence: "Entity schema includes name, url, description and sameAs." };
    }
    return {
      passed: false,
      severity: "info",
      evidence: `Entity schema is missing: ${missing.join(", ")}.`,
      fix: {
        what: `Add the missing entity fields: ${missing.join(", ")}.`,
        why: "Each missing field is a fact an engine now has to guess or omit.",
        how: "Populate these properties on the Organization/Person JSON-LD node.",
      },
    };
  },
});

/** Schema types that map content directly to user questions — heavily cited by answer engines. */
const ANSWER_SCHEMA_TYPES = new Set(["FAQPage", "QAPage", "HowTo"]);

/** Answer-format structured data (FAQ / Q&A / How-To) is present. */
export const answerSchema = defineCheck({
  id: "schema.answer-format",
  scope: "page",
  category: "structured-data",
  requires: ["html"],
  evaluate({ resources }) {
    const root = getDocument(resources.get<HtmlValue>("html"));
    if (!root) return unfetched("info", "Serve the page so its structured data can be read.");
    const { types } = readJsonLd(root);
    const found = [...types].filter((t) => ANSWER_SCHEMA_TYPES.has(t));
    if (found.length > 0) {
      return { passed: true, severity: "info", evidence: `Answer-format schema present: ${found.join(", ")}.` };
    }
    return {
      passed: false,
      severity: "info",
      evidence: "No FAQPage / QAPage / HowTo JSON-LD.",
      fix: {
        what: "Add FAQ or How-To structured data where the content fits.",
        why: "Answer engines heavily cite FAQ/Q&A/How-To markup because it maps directly to the questions users ask.",
        how: "Add FAQPage (question/answer pairs) or HowTo (ordered steps) JSON-LD to relevant pages.",
      },
    };
  },
});

/** Sane heading hierarchy: exactly one h1 and no skipped levels. */
export const headingHierarchy = defineCheck({
  id: "content.heading-hierarchy",
  scope: "page",
  category: "structured-data",
  requires: ["html"],
  evaluate({ resources }) {
    const root = getDocument(resources.get<HtmlValue>("html"));
    if (!root) return unfetched("info", "Serve the page so its headings can be read.");
    const headings = root
      .querySelectorAll("h1, h2, h3, h4, h5, h6")
      .map((h) => Number(h.tagName.slice(1)));
    const h1Count = headings.filter((l) => l === 1).length;

    const problems: string[] = [];
    if (h1Count === 0) problems.push("no <h1>");
    else if (h1Count > 1) problems.push(`${h1Count} <h1> elements`);

    let prev = 0;
    for (const level of headings) {
      if (prev && level > prev + 1) problems.push(`h${prev} jumps to h${level}`);
      prev = level;
    }

    if (problems.length === 0) {
      return { passed: true, severity: "info", evidence: `Single h1 and ${headings.length} headings in order.` };
    }
    return {
      passed: false,
      severity: "info",
      evidence: problems.join("; ") + ".",
      fix: {
        what: "Use one h1 and step heading levels by one.",
        why: "A clean heading outline helps engines segment and quote the page accurately.",
        how: "Keep a single h1 for the page title and avoid skipping levels (h2 before h3, etc.).",
      },
    };
  },
});
