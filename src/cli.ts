#!/usr/bin/env node
/**
 * geo-auditor CLI — the zero-install way to try the auditor:
 *
 *   npx geo-auditor https://example.com          # audit a live URL
 *   npx geo-auditor --html page.html             # audit a local file (offline)
 *   cat page.html | npx geo-auditor -            # audit HTML from stdin
 *
 * A thin adapter over the library: it parses argv, calls {@link audit} /
 * {@link auditHtml}, and serializes the same versioned `Result` the API returns —
 * as a human report by default, or raw JSON with `--json`. It adds no scoring or
 * check logic of its own (see src/types.ts: adapters only serialize).
 */
import { readFileSync } from "node:fs";
import { audit, auditHtml } from "./index";
import { CATEGORY_LABELS, type Category, type Result, type Severity } from "./types";
import { ENGINE_VERSION } from "./version";

// --- tiny ANSI helper (no dependency); honors NO_COLOR and non-TTY pipes ------
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: string) => (s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = paint("1");
const dim = paint("2");
const red = paint("31");
const green = paint("32");
const yellow = paint("33");
const cyan = paint("36");

const HELP = `${bold("geo-auditor")} — score a page for how well AI crawlers can read it

${bold("Usage")}
  geo-auditor <url>              Audit a live URL (fetches robots/sitemap/llms.txt)
  geo-auditor --html <file>      Audit a local HTML file, no network
  geo-auditor -                  Audit HTML piped on stdin, no network

${bold("Options")}
  --url <url>     Page identity for --html/stdin (canonical & HTTPS checks)
  --json          Print the raw JSON Result instead of a report
  --min <0-100>   Exit non-zero if the overall score is below this (CI gate)
  -h, --help      Show this help
  -v, --version   Show the engine version

${bold("Examples")}
  npx geo-auditor https://example.com
  npx geo-auditor https://example.com --min 90     # fail CI under 90
  npx geo-auditor --html dist/index.html --url https://acme.com/
  curl -s https://acme.com | npx geo-auditor - --url https://acme.com/`;

interface Args {
  positional?: string;
  html?: string;
  url?: string;
  json: boolean;
  min?: number;
  help: boolean;
  version: boolean;
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = { json: false, help: false, version: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case "-h":
      case "--help":
        args.help = true;
        break;
      case "-v":
      case "--version":
        args.version = true;
        break;
      case "--json":
        args.json = true;
        break;
      case "--html":
        args.html = argv[++i];
        break;
      case "--url":
        args.url = argv[++i];
        break;
      case "--min":
        args.min = Number(argv[++i]);
        break;
      default:
        // First non-flag token is the target (a URL, or "-" for stdin).
        if (args.positional === undefined) args.positional = a;
    }
  }
  return args;
}

const bar = (score: number, width = 20): string => {
  const filled = Math.round((score / 100) * width);
  return "█".repeat(filled) + dim("░".repeat(width - filled));
};

const tint = (score: number) => (score >= 90 ? green : score >= 70 ? yellow : red);
const SEV_ORDER: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
const sevTag = (s: Severity) =>
  ({ critical: red("critical"), warning: yellow("warning"), info: dim("info") })[s];

function report(result: Result): void {
  const { score } = result;
  const pct = tint(score.overall);

  console.log("");
  console.log(`  ${bold(result.target)}`);
  console.log(
    `  ${pct(bold(`${score.overall}/100`))}  ${bar(score.overall)}  ${dim(`AI-readiness`)}`,
  );
  console.log("");

  // Per-category scores, worst first — where to spend effort.
  const cats = [...score.categories].sort((a, b) => a.score - b.score);
  for (const c of cats) {
    const label = CATEGORY_LABELS[c.category as Category] ?? c.category;
    console.log(
      `  ${tint(c.score)(String(c.score).padStart(3))}  ${dim(bar(c.score, 12))}  ${label}`,
    );
  }

  // Failing findings, most severe first, each with its fix.
  const fails = result.findings
    .filter((f) => !f.passed)
    .sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);

  console.log("");
  if (fails.length === 0) {
    console.log(`  ${green("✓")} No issues found across ${result.findings.length} checks.`);
  } else {
    const passed = result.findings.length - fails.length;
    console.log(`  ${bold(`${fails.length} to fix`)} ${dim(`· ${passed} passing`)}`);
    console.log("");
    for (const f of fails) {
      console.log(`  ${sevTag(f.severity)} ${cyan(f.id)}`);
      console.log(`    ${f.evidence}`);
      if (f.fix) console.log(`    ${dim("→")} ${f.fix.what}`);
    }
  }
  console.log("");
  console.log(dim(`  engine ${result.engineVersion} · scoring ${result.scoringVersion}`));
  console.log("");
}

function readStdin(): string {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    console.log(HELP);
    return 0;
  }
  if (args.version) {
    console.log(ENGINE_VERSION);
    return 0;
  }

  let result: Result;
  if (args.html !== undefined) {
    result = await auditHtml(readFileSync(args.html, "utf8"), { url: args.url });
  } else if (args.positional === "-") {
    result = await auditHtml(readStdin(), { url: args.url });
  } else if (args.positional) {
    result = await audit(args.positional);
  } else {
    console.error(HELP);
    return 2;
  }

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    report(result);
  }

  // CI gate: below the threshold is a non-zero exit so builds can fail on it.
  if (args.min !== undefined && result.score.overall < args.min) {
    if (!args.json) {
      console.error(
        red(`  ✗ score ${result.score.overall} is below --min ${args.min}`) + "\n",
      );
    }
    return 1;
  }
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(red(`geo-auditor: ${err instanceof Error ? err.message : String(err)}`));
    process.exit(2);
  });
