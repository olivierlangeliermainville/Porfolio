import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { prefersReducedMotion } from '@/lib/motion';

gsap.registerPlugin(ScrollTrigger, SplitText);

// Seconds between two characters
const CHAR_DELAY = 0.03;
// Seconds between two texts that come into view together
const TEXT_DELAY = 0.12;
// Where the typing starts: the text's top crossing this screen height. Clamped to the page's
// scroll, or the texts at the very bottom (the footer) would never get there
const START = 'clamp(top 90%)';

/**
 * Types a short text in, a character at a time, like a terminal. The text's characters are hidden
 * right away, then shown one by one when the tween plays. Split back into its plain text once typed
 * (a script rewriting it in the meantime, like <Clock/>, only shows it early). For short texts:
 * labels, captions, eyebrows. Add the tween to a timeline, or pass `paused: true` to play it later
 *
 * @example
 * timeline.add(typeIn(label), 'texts');
 */
export function typeIn(element, vars = {}) {
  const split = SplitText.create(element, { type: 'chars' });
  return gsap.fromTo(
    split.chars,
    { autoAlpha: 0 },
    { autoAlpha: 1, duration: 0.01, stagger: CHAR_DELAY, ...vars, onComplete: () => split.revert() }
  );
}

/**
 * Types in every `[data-type-in]` when it comes into view (see `typeIn`). Those that come in
 * together type one after the other, in the page order. Called once from Layout.astro
 *
 * Don't use it inside a sticky block (the trigger is measured in the flow) or on a text another
 * script rewrites or animates character by character.
 *
 * @example
 * <Text size="caption" text="Status" data-type-in />
 */
export function useTypeIn(root = document) {
  if (prefersReducedMotion()) return;

  const texts = [...root.querySelectorAll('[data-type-in]')];
  // Hidden from now on, played when they come in
  const tweens = new Map(texts.map((text) => [text, typeIn(text, { paused: true })]));

  ScrollTrigger.batch(texts, {
    start: START,
    once: true,
    // restart(true) counts the delay, play() would skip it on a paused tween
    onEnter: (batch) =>
      batch.forEach((text, index) =>
        tweens
          .get(text)
          .delay(index * TEXT_DELAY)
          .restart(true)
      )
  });
}
