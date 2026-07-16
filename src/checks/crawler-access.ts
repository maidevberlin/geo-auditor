import { defineCheck } from "./define";
import { getDocument } from "../resources/http";
import type { HeadersValue, HtmlValue, Robots, RobotsValue } from "../resources/http";

/**
 * Answer-engine crawlers: they fetch pages to build AI answers and citations.
 * Blocking any of these removes you from that engine's answers — a visibility
 * loss, hence critical. Match on the product token only (robots.txt is by token).
 */
const ANSWER_BOTS = [
  "OAI-SearchBot", // OpenAI / ChatGPT search
  "ChatGPT-User", // ChatGPT user-triggered fetch
  "PerplexityBot", // Perplexity search
  "ClaudeBot", // Anthropic crawler
  "Claude-SearchBot", // Anthropic search
  "Claude-User", // Claude user-triggered fetch
  "Applebot", // Apple / Siri
] as const;

/**
 * Training / opt-out crawlers. Blocking these keeps content out of model
 * training but does NOT affect AI-search citations — a licensing policy choice,
 * not a visibility bug. Reported for awareness, never penalised.
 * Note: Google-Extended and Applebot-Extended are robots.txt opt-out *directives*,
 * not fetching bots.
 */
const TRAINING_BOTS = [
  "GPTBot",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
] as const;

function blockedFrom(robots: Robots, url: string, bots: readonly string[]): string[] {
  return bots.filter((bot) => robots.isAllowed(url, bot) === false);
}

/** Same URL ignoring a trailing slash and the fragment — so a bare host vs "/" isn't a "redirect". */
function sameUrlLoose(a: string, b: string): boolean {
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

/** Answer-engine crawlers can fetch this URL (blocking them costs AI visibility). */
export const answerBotsAllowed = defineCheck({
  id: "crawler.answer-bots-allowed",
  scope: "page",
  category: "crawler-access",
  // Needs html too: robots rules are matched against the page's final URL
  // (after redirects), which must share the origin of the robots.txt fetched.
  requires: ["html", "robotsTxt"],
  evaluate({ target, resources }) {
    const r = resources.get<RobotsValue>("robotsTxt");
    if (!r?.ok || !r.value) {
      // Fetch failed — we could not read robots.txt, so access is unverified.
      // Don't penalise (it may simply be absent), but say so honestly rather
      // than claim a clean pass that could mask a real block.
      return {
        passed: true,
        severity: "critical",
        evidence: `robots.txt could not be fetched${r?.error ? ` (${r.error})` : ""}; assuming AI answer engines are allowed, but access could not be verified.`,
      };
    }
    if (!r.value.present) {
      return {
        passed: true,
        severity: "critical",
        evidence: "No robots.txt at the origin; AI answer engines are allowed by default.",
      };
    }
    const finalUrl = resources.get<HtmlValue>("html")?.value?.finalUrl ?? target.url;
    const blocked = blockedFrom(r.value.robots, finalUrl, ANSWER_BOTS);
    if (blocked.length === 0) {
      return {
        passed: true,
        severity: "critical",
        evidence: `All ${ANSWER_BOTS.length} AI answer-engine crawlers are allowed to fetch this URL.`,
      };
    }
    return {
      passed: false,
      severity: "critical",
      evidence: `Blocked by robots.txt: ${blocked.join(", ")}.`,
      fix: {
        what: `Allow ${blocked.join(", ")} to crawl this URL in robots.txt.`,
        why: "Answer engines that are disallowed will not fetch this page, so it can never be cited.",
        how: 'Remove the Disallow rule matching these user-agents, or add explicit "User-agent: <bot>" groups with "Allow: /".',
      },
    };
  },
});

/** Informational: whether AI training/opt-out crawlers are allowed. Never penalised. */
export const trainingBotsAllowed = defineCheck({
  id: "crawler.training-bots-allowed",
  scope: "page",
  category: "crawler-access",
  requires: ["html", "robotsTxt"],
  evaluate({ target, resources }) {
    const r = resources.get<RobotsValue>("robotsTxt");
    if (!r?.ok || !r.value) {
      return { passed: true, severity: "info", evidence: "No robots.txt in effect; AI training crawlers are allowed by default." };
    }
    const finalUrl = resources.get<HtmlValue>("html")?.value?.finalUrl ?? target.url;
    const blocked = blockedFrom(r.value.robots, finalUrl, TRAINING_BOTS);
    // Blocking training crawlers is a legitimate policy choice — report, don't penalise.
    return {
      passed: true,
      severity: "info",
      evidence:
        blocked.length === 0
          ? `All ${TRAINING_BOTS.length} AI training crawlers are allowed.`
          : `Training/opt-out crawlers blocked (a licensing choice, no effect on AI answers): ${blocked.join(", ")}.`,
    };
  },
});

/** robots.txt exists and is served. */
export const robotsPresent = defineCheck({
  id: "crawler.robots-present",
  scope: "site",
  category: "crawler-access",
  requires: ["robotsTxt"],
  evaluate({ resources }) {
    const r = resources.get<RobotsValue>("robotsTxt");
    if (r?.ok && r.value?.present) {
      return {
        passed: true,
        severity: "warning",
        evidence: `robots.txt found (${r.value.raw.length} bytes).`,
      };
    }
    return {
      passed: false,
      severity: "warning",
      evidence: "No robots.txt found at the origin root.",
      fix: {
        what: "Publish a robots.txt at the origin root.",
        why: "Crawlers look for /robots.txt first; its absence is a missed chance to grant access and point to the sitemap.",
        how: "Add /robots.txt granting the AI bots access and listing your sitemap with a Sitemap: line.",
      },
    };
  },
});

/** Page returns 200 and carries no noindex directive (meta or header). */
export const pageIndexable = defineCheck({
  id: "crawler.page-indexable",
  scope: "page",
  category: "crawler-access",
  requires: ["html", "headers"],
  evaluate({ resources }) {
    const html = resources.get<HtmlValue>("html");
    if (!html?.ok || !html.value) {
      return {
        passed: false,
        severity: "critical",
        evidence: html?.error ? `Page could not be fetched: ${html.error}` : "Page could not be fetched.",
        fix: {
          what: "Make the page return a successful HTTP response.",
          why: "A page that does not load cannot be ingested or cited by any engine.",
          how: "Fix the server error or bad URL so the page responds with HTTP 200.",
        },
      };
    }

    const problems: string[] = [];
    if (html.value.status !== 200) problems.push(`HTTP ${html.value.status}`);

    const root = getDocument(html);
    const metaRobots = root
      ?.querySelectorAll("meta")
      .find((m) => (m.getAttribute("name") ?? "").toLowerCase() === "robots")
      ?.getAttribute("content");
    if (metaRobots && /noindex/i.test(metaRobots)) {
      problems.push(`<meta name="robots" content="${metaRobots}">`);
    }

    const xRobots = resources.get<HeadersValue>("headers")?.value?.headers["x-robots-tag"];
    if (xRobots && /noindex/i.test(xRobots)) problems.push(`X-Robots-Tag: ${xRobots}`);

    if (problems.length === 0) {
      return {
        passed: true,
        severity: "critical",
        evidence: "Page returns 200 with no noindex directive.",
      };
    }
    return {
      passed: false,
      severity: "critical",
      evidence: problems.join("; "),
      fix: {
        what: "Remove noindex and serve the page with HTTP 200.",
        why: "noindex tells engines to drop the page entirely, so it cannot be ingested or cited.",
        how: "Delete the noindex from the robots meta tag and the X-Robots-Tag header, and return a 200 status.",
      },
    };
  },
});

/** The URL resolves to a successful (2xx) response; redirects are surfaced. */
export const httpStatus = defineCheck({
  id: "crawler.http-status",
  scope: "page",
  category: "crawler-access",
  requires: ["html"],
  evaluate({ target, resources }) {
    const html = resources.get<HtmlValue>("html");
    if (!html?.ok || !html.value) {
      return {
        passed: false,
        severity: "critical",
        evidence: `Page could not be fetched${html?.error ? `: ${html.error}` : ""}.`,
        fix: {
          what: "Return a successful HTTP response for this URL.",
          why: "A URL that does not resolve to content cannot be ingested or cited by any engine.",
          how: "Fix the server error, DNS or bad URL so the address responds with a 2xx status.",
        },
      };
    }
    const { status, finalUrl } = html.value;
    const redirected = !sameUrlLoose(target.url, finalUrl);
    const redirectNote = redirected ? ` (redirected to ${finalUrl})` : "";
    if (status >= 200 && status < 300) {
      return {
        passed: true,
        severity: "warning",
        evidence: redirected
          ? `Resolves to HTTP ${status} via a redirect to ${finalUrl}.`
          : `Returns HTTP ${status} directly, no redirect.`,
        ...(redirected
          ? {
              fix: {
                what: "Link to the final URL directly to avoid the redirect hop.",
                why: "Redirects cost crawl budget and can dilute signals between the requested and final URL.",
                how: `Update internal links and canonical to point straight at ${finalUrl}.`,
              },
            }
          : {}),
      };
    }
    return {
      passed: false,
      severity: "critical",
      evidence: `Page returns HTTP ${status}${redirectNote}.`,
      fix: {
        what: "Serve the page with a 2xx status.",
        why: `A ${status} response gives engines no content to ingest for this URL.`,
        how: "Fix the route or redirect target so the URL returns HTTP 200.",
      },
    };
  },
});

/** Page is served over HTTPS. */
export const https = defineCheck({
  id: "crawler.https",
  scope: "page",
  category: "crawler-access",
  requires: ["html"],
  evaluate({ target, resources }) {
    // A successful fetch already implies a usable TLS chain; here we confirm the
    // final URL (after redirects) is https.
    const finalUrl = resources.get<HtmlValue>("html")?.value?.finalUrl ?? target.url;
    if (new URL(finalUrl).protocol === "https:") {
      return { passed: true, severity: "warning", evidence: `Served over HTTPS (${finalUrl}).` };
    }
    return {
      passed: false,
      severity: "warning",
      evidence: `Not served over HTTPS: ${finalUrl}.`,
      fix: {
        what: "Serve the site over HTTPS.",
        why: "Engines and users distrust plain HTTP; some crawlers skip it outright.",
        how: "Install a TLS certificate and redirect all HTTP traffic to the HTTPS equivalent.",
      },
    };
  },
});
