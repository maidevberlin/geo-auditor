import { describe, expect, test } from "bun:test";
import {
  answerBotsAllowed,
  httpStatus,
  https,
  pageIndexable,
  robotsPresent,
  trainingBotsAllowed,
} from "../src/checks/crawler-access";
import {
  context,
  failedHtmlResource,
  failedRobotsResource,
  headersResource,
  htmlResource,
  missingRobotsResource,
  robotsResource,
  run,
} from "./helpers";

describe("crawler.answer-bots-allowed", () => {
  test("passes when robots allows all", async () => {
    const f = await run(
      answerBotsAllowed,
      context([htmlResource("<html></html>"), robotsResource("User-agent: *\nDisallow:")]),
    );
    expect(f.passed).toBe(true);
    expect(f.severity).toBe("critical");
  });

  test("fails when an answer bot is disallowed", async () => {
    const robots = "User-agent: PerplexityBot\nDisallow: /";
    const f = await run(answerBotsAllowed, context([htmlResource("<html></html>"), robotsResource(robots)]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("PerplexityBot");
    expect(f.fix).toBeDefined();
  });

  test("passes (default-allow) when robots.txt is absent", async () => {
    const f = await run(answerBotsAllowed, context([htmlResource("<html></html>"), missingRobotsResource()]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("No robots.txt");
  });

  test("does not claim a clean pass when robots.txt fetch failed", async () => {
    const f = await run(answerBotsAllowed, context([htmlResource("<html></html>"), failedRobotsResource()]));
    expect(f.passed).toBe(true); // don't penalise an unverifiable fetch
    expect(f.evidence).toContain("could not be fetched");
    expect(f.evidence).toContain("could not be verified");
  });

  test("matches rules against the final (redirected) URL", async () => {
    // robots blocks PerplexityBot; page redirected to www where the rule lives.
    const robots = "User-agent: PerplexityBot\nDisallow: /";
    const f = await run(
      answerBotsAllowed,
      context(
        [
          htmlResource("<html></html>", { finalUrl: "https://www.example.com/" }),
          robotsResource(robots, { url: "https://www.example.com/" }),
        ],
        { url: "https://example.com/" },
      ),
    );
    expect(f.passed).toBe(false);
  });
});

describe("crawler.training-bots-allowed", () => {
  test("never penalises — passes even when training bots are blocked", async () => {
    const robots = "User-agent: GPTBot\nDisallow: /";
    const f = await run(trainingBotsAllowed, context([htmlResource("<html></html>"), robotsResource(robots)]));
    expect(f.passed).toBe(true);
    expect(f.severity).toBe("info");
    expect(f.evidence).toContain("GPTBot");
  });
});

describe("crawler.robots-present", () => {
  test("passes when robots.txt exists", async () => {
    const f = await run(robotsPresent, context([robotsResource("User-agent: *\nDisallow:")]));
    expect(f.passed).toBe(true);
  });
  test("fails when robots.txt is absent", async () => {
    const f = await run(robotsPresent, context([missingRobotsResource()]));
    expect(f.passed).toBe(false);
  });
});

describe("crawler.page-indexable", () => {
  test("passes on 200 with no noindex", async () => {
    const f = await run(pageIndexable, context([htmlResource("<html></html>"), headersResource({})]));
    expect(f.passed).toBe(true);
  });
  test("fails on non-200", async () => {
    const f = await run(
      pageIndexable,
      context([htmlResource("<html></html>", { status: 404 }), headersResource({}, 404)]),
    );
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("404");
  });
  test("fails on meta robots noindex", async () => {
    const html = '<html><head><meta name="robots" content="noindex,follow"></head></html>';
    const f = await run(pageIndexable, context([htmlResource(html), headersResource({})]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("noindex");
  });
  test("fails on X-Robots-Tag noindex header", async () => {
    const f = await run(
      pageIndexable,
      context([htmlResource("<html></html>"), headersResource({ "x-robots-tag": "noindex" })]),
    );
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("X-Robots-Tag");
  });
});

describe("crawler.http-status", () => {
  test("passes on a direct 200", async () => {
    const f = await run(httpStatus, context([htmlResource("<html></html>")]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("directly");
  });
  test("passes but surfaces a redirect", async () => {
    const f = await run(
      httpStatus,
      context(
        [htmlResource("<html></html>", { finalUrl: "https://www.example.com/" })],
        { url: "https://example.com/" },
      ),
    );
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("redirect");
    expect(f.fix).toBeDefined();
  });
  test("ignores a trailing-slash-only difference", async () => {
    const f = await run(
      httpStatus,
      context([htmlResource("<html></html>", { finalUrl: "https://example.com/" })], { url: "https://example.com" }),
    );
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("directly");
  });
  test("fails on a non-2xx status", async () => {
    const f = await run(httpStatus, context([htmlResource("<html></html>", { status: 503 })]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("503");
  });
  test("fails when the page could not be fetched", async () => {
    const f = await run(httpStatus, context([failedHtmlResource()]));
    expect(f.passed).toBe(false);
  });
});

describe("crawler.https", () => {
  test("passes for https", async () => {
    const f = await run(https, context([htmlResource("<html></html>", { finalUrl: "https://example.com/" })]));
    expect(f.passed).toBe(true);
  });
  test("fails for http", async () => {
    const f = await run(
      https,
      context([htmlResource("<html></html>", { url: "http://example.com/", finalUrl: "http://example.com/" })], {
        url: "http://example.com/",
      }),
    );
    expect(f.passed).toBe(false);
  });
});
