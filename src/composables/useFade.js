/**
 * Fades and lifts in every `[data-fade]`, on page load or when scrolled into view.
 * Called once from layouts/Layout.astro. Depends on gsap (ScrollTrigger); global.css hides
 * `[data-fade]` until it plays.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { prefersReducedMotion } from '@/lib/motion';

gsap.registerPlugin(ScrollTrigger);

// How far below its place an element starts, in px
const LIFT_DISTANCE = 24;
// Seconds, when the element has no `data-duration`
const DEFAULT_DURATION = 0.8;
const EASE = 'power3.out';
// With `data-scroll`: plays when the element's top crosses this screen height
const SCROLL_START = 'top 85%';

/**
 * Put `data-fade` on any element. `data-scroll` waits for it to come into view, `data-delay` and
 * `data-duration` (seconds) tune it.
 *
 * @example
 * <div data-fade>Plays on page load</div>
 * <div data-fade data-scroll data-delay="0.2">Plays when scrolled into view</div>
 */
export function useFade(root = document) {
  if (prefersReducedMotion()) return;

  root.querySelectorAll('[data-fade]').forEach((element) => {
    gsap.fromTo(
      element,
      { opacity: 0, y: LIFT_DISTANCE },
      {
        opacity: 1,
        y: 0,
        duration: Number(element.dataset.duration ?? DEFAULT_DURATION),
        delay: Number(element.dataset.delay ?? 0),
        ease: EASE,
        scrollTrigger: element.hasAttribute('data-scroll')
          ? { trigger: element, start: SCROLL_START, once: true }
          : undefined
      }
    );
  });

  // Trigger positions are measured once: recompute them when the page height changes (web fonts
  // swapping in, images loading), or the sections below never play. Once per frame at most
  let refreshFrame;
  new ResizeObserver(() => {
    cancelAnimationFrame(refreshFrame);
    refreshFrame = requestAnimationFrame(() => ScrollTrigger.refresh());
  }).observe(document.body);
}
