/**
 * Normalize a user-supplied target string into a canonical, scheme-qualified URL.
 *
 * The public entry points accept whatever a human would paste — `example.com`,
 * `www.example.com/blog`, a copied `https://…` — but a `Target.url` is contractually
 * "already-normalized" (see src/types.ts), and the fetch layer and HTTPS/canonical
 * checks all read it verbatim. So we qualify it once, here, at the boundary:
 *
 *   - A bare host or path gets `https://` — never plain `http://`. The auditor
 *     grades HTTPS as a signal, so the tolerant default must be the secure one.
 *   - An explicit scheme is left untouched, so `http://…` stays `http` (the caller
 *     meant it) and non-web schemes fail loudly downstream rather than being rewritten.
 *   - Surrounding whitespace (from a copy-paste) is trimmed.
 */
export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
}
