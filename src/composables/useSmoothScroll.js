/**
 * Smooth scroll with Lenis, driven by the gsap ticker so ScrollTrigger stays in sync, plus helpers
 * to scroll to a point and to lock the scroll. Started once from layouts/Layout.astro; the helpers
 * are used by UI/MediaViewer.astro and Home/Work/scripts/desktop.js. Depends on lenis and gsap.
 */
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { prefersReducedMotion } from '@/lib/motion';

gsap.registerPlugin(ScrollTrigger);

// Seconds a scrollToY() takes with Lenis
const SCROLL_TO_DURATION = 1.2;

/** @type {Lenis | undefined} the running instance, none with reduced motion */
let lenis;

/**
 * Scrolls the page to `y` px, with Lenis when it's running, otherwise natively.
 * Smooth, the visitor can't scroll during it and `onComplete` is called once it's there.
 * `immediate` jumps there, ex: when the page animates the change itself.
 *
 * @param {number} y
 * @param {{ immediate?: boolean, onComplete?: () => void }} [options]
 * @example
 * scrollToY(section.offsetTop, { onComplete: () => console.log('arrived') });
 */
export function scrollToY(y, { immediate = false, onComplete } = {}) {
  if (lenis) {
    lenis.scrollTo(y, { duration: SCROLL_TO_DURATION, lock: true, force: true, immediate, onComplete });
    return;
  }

  // Less than a px away counts as there: no `scrollend` would fire
  const isInstant = immediate || prefersReducedMotion() || Math.abs(window.scrollY - y) < 1;
  if (onComplete && !isInstant) window.addEventListener('scrollend', () => onComplete(), { once: true });
  window.scrollTo({ top: y, behavior: isInstant ? 'auto' : 'smooth' });
  if (onComplete && isInstant) onComplete();
}

/**
 * Stops the page from scrolling, ex: while a modal is open, or lets it scroll again
 *
 * @param {boolean} isLocked
 */
export function setScrollLocked(isLocked) {
  if (isLocked) lenis?.stop();
  else lenis?.start();
  document.documentElement.style.overflow = isLocked ? 'hidden' : '';
}

/**
 * Starts the smooth scroll. Skipped when motion is reduced (native scroll).
 *
 * @returns {Lenis | undefined} the instance, ex: to `lenis.stop()` while a modal is open
 */
export function useSmoothScroll() {
  if (prefersReducedMotion()) return;

  // `anchors`: in-page links (#work, #about) scroll smoothly too
  const instance = new Lenis({ autoRaf: false, anchors: true });

  instance.on('scroll', ScrollTrigger.update);
  // The ticker's time is in seconds, Lenis wants ms
  gsap.ticker.add((time) => instance.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  lenis = instance;
  return instance;
}
