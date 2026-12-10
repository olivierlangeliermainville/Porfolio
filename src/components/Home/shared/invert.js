import gsap from 'gsap';
import { prefersReducedMotion } from '@/lib/motion';

/**
 * The inverted copy over an active name row (`[data-name-row-invert]`, see NameRow.astro), like a
 * highlighted line in a ledger: it slides in from the left when the name becomes active and out to
 * the right when it's no longer. Used by Work, Trials, Capabilities, About and the trial page.
 * A fill always completes before it retracts: scrolling fast past a few names, each one fills fully
 * then slides out, instead of a sliver flashing in and out.
 */

// Duration of a slide in or out, in seconds
const SLIDE_DURATION = 0.6;
const SLIDE_EASE = 'expo.inOut';

// Clip-path states of the invert: hidden on the left, fully shown, hidden on the right
const CLIP_HIDDEN_LEFT = 'inset(0% 100% 0% 0%)';
const CLIP_SHOWN = 'inset(0% 0% 0% 0%)';
const CLIP_HIDDEN_RIGHT = 'inset(0% 0% 0% 100%)';

// Running tweens per invert element
const fills = new WeakMap();
const retracts = new WeakMap();

/** Slides `invert` in (`isActive`) or out. `animate` false jumps to the end, ex: on a refresh */
export function slideInvert(invert, isActive, animate = true) {
  const duration = !animate || prefersReducedMotion() ? 0 : SLIDE_DURATION;
  const fill = fills.get(invert);
  const isFilling = duration > 0 && !!fill?.isActive();

  if (isActive) {
    // Active again while still filling: let the fill go on, cancel the retract waiting for it
    if (isFilling) {
      retracts.get(invert)?.kill();
      return;
    }
    const tween = gsap.fromTo(
      invert,
      { clipPath: CLIP_HIDDEN_LEFT },
      { clipPath: CLIP_SHOWN, duration, ease: SLIDE_EASE, overwrite: true }
    );
    fills.set(invert, tween);
  } else {
    // Out to the right, once the fill is complete
    const delay = isFilling ? fill.duration() - fill.time() : 0;
    retracts.set(
      invert,
      gsap.to(invert, { clipPath: CLIP_HIDDEN_RIGHT, duration, ease: SLIDE_EASE, delay, overwrite: !delay })
    );
  }
}

/**
 * Marks the item at `index` with `data-active` and slides the inverts: in for the newly active
 * one, out for the one that was. The others don't move. `index` -1 deactivates them all
 */
export function markActive(items, inverts, index) {
  items.forEach((item, itemIndex) => {
    const isActive = itemIndex === index;
    if (item.hasAttribute('data-active') === isActive) return;

    item.toggleAttribute('data-active', isActive);
    slideInvert(inverts[itemIndex], isActive);
  });
}
