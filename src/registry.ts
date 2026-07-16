import type { Check, CheckScope, ResourceKind } from "./types";

/**
 * Registry of Check plugins. Adding a signal = register a new Check module.
 * No core change, and Checks stay independent of one another.
 */
export class CheckRegistry {
  private readonly checks = new Map<string, Check>();

  /** Register a Check. Throws on duplicate id — ids must be stable and unique. */
  register(check: Check): this {
    if (this.checks.has(check.id)) {
      throw new Error(`Check already registered: ${check.id}`);
    }
    this.checks.set(check.id, check);
    return this;
  }

  registerAll(checks: readonly Check[]): this {
    for (const check of checks) this.register(check);
    return this;
  }

  get(id: string): Check | undefined {
    return this.checks.get(id);
  }

  all(): Check[] {
    return [...this.checks.values()];
  }

  byScope(scope: CheckScope): Check[] {
    return this.all().filter((c) => c.scope === scope);
  }

  /** Union of every Resource kind required by the registered Checks. */
  requiredResources(scope?: CheckScope): Set<ResourceKind> {
    return requiredResourceKinds(scope ? this.byScope(scope) : this.all());
  }
}

/** Union of every Resource kind a given set of Checks requires. */
export function requiredResourceKinds(
  checks: readonly Check[],
): Set<ResourceKind> {
  const kinds = new Set<ResourceKind>();
  for (const check of checks) {
    for (const kind of check.requires) kinds.add(kind);
  }
  return kinds;
}

/** Shared default registry. Adapters may build their own instead. */
export const defaultRegistry = new CheckRegistry();
