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
  test("nav/footer boilerplate alone doesn't clear the bar", async () => {
    const html = `<html><body><nav>${"menu ".repeat(200)}</nav><main></main><footer>${"foot ".repeat(200)}</footer></body></html>`;
    const f = await run(textPresent, context([htmlResource(html)]));
    expect(f.passed).toBe(false);
    expect(f.evidence).toContain("0 words");
  });
  test("counts real content wherever it lives (sibling of an empty <main>)", async () => {
    const html = `<html><body><main></main><section><p>${"word ".repeat(150)}</p></section></body></html>`;
    const f = await run(textPresent, context([htmlResource(html)]));
    expect(f.passed).toBe(true);
  });
  test("does not double-count text nested in overlapping landmarks", async () => {
    const html = `<html><body><main><article><p>${"word ".repeat(150)}</p></article></main></body></html>`;
    const f = await run(textPresent, context([htmlResource(html)]));
    expect(f.passed).toBe(true);
    expect(f.evidence).toContain("150 words"); // not 300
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
