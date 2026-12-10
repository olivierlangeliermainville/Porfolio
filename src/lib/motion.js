/**
 * The visitor's motion and pointer preferences, checked before any JS animation or cursor effect.
 * Used across src/ (composables, lib/pixels, lib/pixelText, the Home sections).
 */

/** The visitor asked for less motion in their OS settings */
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
/** A mouse or trackpad: a pointer that hovers and is precise */
const MOUSE_QUERY = '(hover: hover) and (pointer: fine)';

/**
 * Check it before any JS animation: skip it, or jump straight to the end state
 *
 * @example
 * if (prefersReducedMotion()) return;
 */
export const prefersReducedMotion = () => window.matchMedia(REDUCED_MOTION_QUERY).matches;

/** True with a mouse: the cursor effects (lib/pixels, lib/pixelText) only run then */
export const hasMouse = () => window.matchMedia(MOUSE_QUERY).matches;
