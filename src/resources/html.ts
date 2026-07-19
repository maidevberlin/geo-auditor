import type { Resource, ResourceKind, Target } from "../types";
import type { HtmlValue } from "./http";
import type { ResourceProvider } from "./provider";

/**
 * Supplies a caller-provided HTML string as the `html` Resource, with no network
 * access. Powers HTML mode (`auditHtml(html)`): checks that need only the page's HTML
 * run against it; any other Resource kind is reported absent, so network-only
 * checks are skipped rather than failed. `url` sets the page's identity (used by
 * canonical / clean-URL / HTTPS checks) — pass the real page URL for best results.
 */
export class HtmlResourceProvider implements ResourceProvider {
  readonly name = "html";

  constructor(
    private readonly html: string,
    private readonly url = "https://example.com/",
  ) {}

  async fetch(_target: Target, kinds: readonly ResourceKind[]): Promise<Resource[]> {
    const fetchedAt = new Date().toISOString();
    return kinds.map((kind): Resource => {
      if (kind === "html") {
        const value: HtmlValue = {
          raw: this.html,
          status: 200,
          finalUrl: this.url,
          contentType: "text/html",
        };
        return { kind: "html", url: this.url, ok: true, status: 200, value, fetchedAt };
      }
      return {
        kind,
        url: this.url,
        ok: false,
        value: null,
        error: "not available in HTML mode",
        fetchedAt,
      };
    });
  }
}
