import { describe, expect, test } from "bun:test";
import { mainContent, textPresent } from "../src/checks/content";
import { context, failedHtmlResource, htmlResource, run } from "./helpers";

const longText = `<p>${"word ".repeat(150)}</p>`;

describe("content.text-present", () => {
  test("passes with plenty of text", async () => {
    const f = await run(textPresent, context([htmlResource(`<html><body>${longText}</body></html>`)]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("words");
  });
  test("fails on thin/JS-only content", async () => {
    const f = await run(textPresent, context([htmlResource("<html><body><div id=app></div></body></html>")]));
    expect(f.passed).toBe(false);
    expect(f.severity).toBe("critical");
  });
  test("ignores script/style text", async () => {
    const html = "<html><body><script>var x = 1; " + "junk ".repeat(200) + "</script><p>short</p></body></html>";
    const f = await run(textPresent, context([htmlResource(html)]));
    expect(f.passed).toBe(false);
  });
  test("fails when the page could not be fetched", async () => {
    const f = await run(textPresent, context([failedHtmlResource()]));
    expect(f.passed).toBe(false);
  });
});

describe("content.semantic-main", () => {
  test("passes with <main>", async () => {
    const f = await run(mainContent, context([htmlResource("<html><body><main>hi</main></body></html>")]));
    expect(f.passed).toBe(true);
  });
  test("passes with <article>", async () => {
    const f = await run(mainContent, context([htmlResource("<html><body><article>hi</article></body></html>")]));
    expect(f.passed).toBe(true);
  });
  test("fails without a landmark", async () => {
    const f = await run(mainContent, context([htmlResource("<html><body><div>hi</div></body></html>")]));
    expect(f.passed).toBe(false);
  });
});
