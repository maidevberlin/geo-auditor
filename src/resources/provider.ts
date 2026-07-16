import type {
  Resource,
  ResourceBundle,
  ResourceKind,
  Target,
} from "../types";

/**
 * A pluggable source of Resources. The engine asks a provider for the Resource
 * kinds the registered Checks require; the provider fetches each once. This is
 * the only place I/O lives in the engine.
 *
 * "Raw HTML first" — the first real provider fetches unrendered HTML + headers +
 * the well-known text files over HTTP. A headless-browser provider (rendered
 * DOM) is added later behind this same interface.
 */
export interface ResourceProvider {
  readonly name: string;
  /**
   * Fetch the requested Resource kinds for a Target. Implementations should
   * fetch each kind at most once and may cache across Targets of the same origin
   * (e.g. robots.txt). A failed fetch is returned as a Resource with ok=false,
   * never thrown — Checks decide what a missing Resource means.
   */
  fetch(
    target: Target,
    kinds: readonly ResourceKind[],
  ): Promise<Resource[]>;
}

/** Build a read-only ResourceBundle over a flat list of Resources. */
export function bundle(resources: readonly Resource[]): ResourceBundle {
  const byKind = new Map<ResourceKind, Resource>();
  for (const r of resources) byKind.set(r.kind, r);
  return {
    get<T = unknown>(kind: ResourceKind) {
      return byKind.get(kind) as Resource<T> | undefined;
    },
    has(kind: ResourceKind) {
      return byKind.has(kind);
    },
  };
}

/**
 * A provider that fetches nothing — every requested kind comes back ok=false.
 * Lets the pipeline run end-to-end with no network. Replaced by a real HTTP
 * provider once the first Checks land.
 */
export class NullResourceProvider implements ResourceProvider {
  readonly name = "null";

  async fetch(
    _target: Target,
    kinds: readonly ResourceKind[],
  ): Promise<Resource[]> {
    const fetchedAt = new Date().toISOString();
    return kinds.map((kind) => ({
      kind,
      url: _target.url,
      ok: false,
      value: null,
      error: "NullResourceProvider fetches nothing",
      fetchedAt,
    }));
  }
}
