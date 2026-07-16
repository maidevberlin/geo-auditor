import type { Check } from "../types";
import type { CheckRegistry } from "../registry";
import {
  answerBotsAllowed,
  httpStatus,
  https,
  pageIndexable,
  robotsPresent,
  trainingBotsAllowed,
} from "./crawler-access";
import { mainContent, textPresent } from "./content";
import { answerSchema, entitySchema, headingHierarchy, jsonLd, schemaCompleteness } from "./structured-data";
import { canonical, htmlLang, metaDescription, openGraph, title } from "./metadata";
import { cleanUrls, llmsTxt, sitemapPresent } from "./discovery";
import { author, dates, lastModified, sameAs } from "./freshness";

/** The v1 checks that ship with the engine. Add a signal = add it here. */
export const defaultChecks: readonly Check[] = [
  // A · Crawler access
  answerBotsAllowed,
  trainingBotsAllowed,
  robotsPresent,
  pageIndexable,
  httpStatus,
  https,
  // B · Content ingestibility
  textPresent,
  mainContent,
  // C · Structured data
  jsonLd,
  entitySchema,
  schemaCompleteness,
  answerSchema,
  headingHierarchy,
  // D · Metadata & identity
  title,
  metaDescription,
  canonical,
  htmlLang,
  openGraph,
  // E · Discovery & AI-guidance
  sitemapPresent,
  llmsTxt,
  cleanUrls,
  // F · Freshness & trust
  dates,
  lastModified,
  author,
  sameAs,
];

/** Register the shipped checks into a registry. */
export function registerDefaultChecks(registry: CheckRegistry): CheckRegistry {
  return registry.registerAll(defaultChecks);
}

export { defineCheck } from "./define";
export type { CheckSpec, Verdict } from "./define";
export { readJsonLd } from "./structured-data";
export type { JsonLd, JsonLdNode } from "./structured-data";
