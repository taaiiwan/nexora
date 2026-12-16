/**
 * Shared numbers for the hero sculpture, used by the page component and by
 * `scripts/brand/render.cjs` (which renders the poster images), so the live
 * WebGL canvas and the pre-rendered poster always frame the sculpture the same way.
 */
import { FLOW } from './flow-design.ts';
import type { Pose } from './flow-design.ts';

/** Poster size in pixels; the canvas uses the same aspect ratio. */
export const POSTER = { width: 1600, height: 1100, smallWidth: 800, smallHeight: 550 } as const;

/** The resting pose of the hero sculpture: the design's own pose, framed for the poster. */
export const HERO_POSE: Pose = { ...FLOW.pose, zoom: 1.4, shiftX: 0, shiftY: 0 };
