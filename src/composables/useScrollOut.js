import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { prefersReducedMotion } from '@/lib/motion';

gsap.registerPlugin(ScrollTrigger);

// Where the leaving starts and ends by default: the element's top crossing these screen heights
const START = 'top 40%';
const END = 'top 15%';

/**
 * Slides every `[data-scroll-out]` up out of its own box as the page scrolls it toward the top of
 * the screen, the reverse of the hero's reveal, and back in when scrolling back up. Played by the
 * scroll (scrubbed), not on its own.
 *
 * It clips the element (clip-path) and moves it by its own height (yPercent): don't use it on an
 * element another animation clips, or inside a sticky block (the trigger is measured in the flow).
 * `data-scroll-out-start` and `-end` change where it plays: ScrollTrigger positions, a number is a
 * scroll position in px. Called once from Layout.astro.
 *
 * @example
 * <p data-scroll-out>Leaves between 40% and 15% of the screen</p>
 * <p data-scroll-out data-scroll-out-start="0" data-scroll-out-end="+=160">Leaves on the first scroll</p>
 */
export function useScrollOut(root = document) {
  if (prefersReducedMotion()) return;

  // A number is a scroll position, anything else a position relative to the element
  const toPosition = (value, fallback) => {
    if (value === undefined) return fallback;
    return value.trim() !== '' && !Number.isNaN(Number(value)) ? Number(value) : value;
  };

  root.querySelectorAll('[data-scroll-out]').forEach((el) => {
    gsap.fromTo(
      el,
      { yPercent: 0, clipPath: 'inset(0% 0% 0% 0%)' },
      {
        yPercent: -100,
        clipPath: 'inset(100% 0% 0% 0%)',
        ease: 'none',
        scrollTrigger: {
          trigger: el,
          start: toPosition(el.dataset.scrollOutStart, START),
          end: toPosition(el.dataset.scrollOutEnd, END),
          scrub: true
        }
      }
    );
  });
}
