import { version } from "../package.json";

/**
 * Versions stamped onto every Result.
 *
 * - ENGINE_VERSION tracks the published package version automatically (read from
 *   package.json at build time), so the stamp never drifts from the release.
 * - SCORING_VERSION is intentionally independent: it identifies the scoring model
 *   (weights + categories) and changes ONLY when scores would change, so two
 *   Results sharing a scoringVersion are directly comparable. Bump it when the
 *   weights or categories change — not on every release.
 */
export const ENGINE_VERSION: string = version;
export const SCORING_VERSION = "0.2.0";
