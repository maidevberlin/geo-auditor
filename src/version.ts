/**
 * Versions stamped onto every Result.
 *
 * - engineVersion changes when Check behaviour or the pipeline changes.
 * - scoringVersion changes when weights/categories change; bumping it lets
 *   stored Findings be re-scored without re-crawling.
 */
export const ENGINE_VERSION = "0.1.0";
export const SCORING_VERSION = "0.1.0";
