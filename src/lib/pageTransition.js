/**
 * Page transitions around the browser's own page loads (no client router: every page's scripts run
 * as usual). Leaving, the cover (UI/PageCover.astro) draws down over the page column by column,
 * like the hero's grid lines on load, then the browser navigates. Arriving, the page starts covered
 * (a sessionStorage flag, read by UI/Head.astro before the first paint) and the cover slides on
 * down to uncover it. Pages wait for that with onPageRevealed() before playing their own entrance.
 *
 * Every link to another page of the site goes this way. A link can play its own exit first: handle
 * the click, `preventDefault()` it, then call navigate() (ex: a trial's card, Home/Trials/Trials.astro).
 * Set up once per page by layouts/Layout.astro. Depends on gsap.
 */
import gsap from 'gsap';
import { prefersReducedMotion } from '@/lib/motion';

// ─── Flags ────────────────────────────────────────────────────────────────────────────────────
// The sessionStorage key set while leaving, and the attribute on <html> while the page is covered.
// UI/Head.astro and UI/PageCover.astro use the same two names: keep them in sync
const STORAGE_KEY = 'page-transition';
const COVERED_ATTRIBUTE = 'data-page-transition';

// ─── Timing ───────────────────────────────────────────────────────────────────────────────────
// Each column of the cover, one after the other from the left. Duration and stagger in seconds
const COVER_DURATION = 0.6;
const COVER_STAGGER = 0.08;
const COVER_EASE = 'expo.inOut';
// Arriving: when the page's own entrance starts, in seconds after the cover starts to leave
const REVEAL_AT = 0.35;

let isRevealed = !document.documentElement.hasAttribute(COVERED_ATTRIBUTE);
// Waiting for the page to be uncovered (onPageRevealed)
const revealCallbacks = [];

const getCoverPanels = () => [...document.querySelectorAll('[data-page-cover-panel]')];

/** Calls `callback` once the page is uncovered: right away when it wasn't covered */
export function onPageRevealed(callback) {
  if (isRevealed) callback();
  else revealCallbacks.push(callback);
}

/** Covers the page, then goes to `href` */
export function navigate(href) {
  const panels = getCoverPanels();
  if (!panels.length || prefersReducedMotion()) {
    window.location.assign(href);
    return;
  }
  sessionStorage.setItem(STORAGE_KEY, '1');
  document.documentElement.setAttribute(COVERED_ATTRIBUTE, '');
  // Anchored at the top and growing: its bottom line moves down with it
  gsap.fromTo(
    panels,
    { height: '0%', alignSelf: 'start' },
    {
      height: '100%',
      duration: COVER_DURATION,
      stagger: COVER_STAGGER,
      ease: COVER_EASE,
      overwrite: true,
      onComplete: () => window.location.assign(href)
    }
  );
}

/** The cover slides on down; the page's entrance starts on the way (REVEAL_AT) */
const uncover = () => {
  sessionStorage.removeItem(STORAGE_KEY);
  const panels = getCoverPanels();
  const reveal = () => {
    isRevealed = true;
    revealCallbacks.splice(0).forEach((callback) => callback());
  };
  if (!panels.length || prefersReducedMotion()) {
    document.documentElement.removeAttribute(COVERED_ATTRIBUTE);
    return reveal();
  }
  gsap
    .timeline({
      onComplete: () => {
        document.documentElement.removeAttribute(COVERED_ATTRIBUTE);
        gsap.set(panels, { clearProps: 'height,alignSelf' });
      }
    })
    // Anchored at the bottom and shrinking: its top edge moves on down
    .fromTo(
      panels,
      { height: '100%', alignSelf: 'end' },
      { height: '0%', duration: COVER_DURATION, stagger: COVER_STAGGER, ease: COVER_EASE }
    )
    .call(reveal, [], REVEAL_AT);
};

/** Called once per page, from Layout.astro */
export function initPageTransition() {
  // Arrived covered: uncover once the fonts are in, so the page shows as it will stay
  if (!isRevealed) document.fonts.ready.then(uncover);

  // Back to a page kept by the browser (back, forward): it's still covered as it was left
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && document.documentElement.hasAttribute(COVERED_ATTRIBUTE)) uncover();
  });

  // The site's links to another page. In-page anchors stay with the smooth scroll
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const hasModifierKey = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (hasModifierKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
    event.preventDefault();
    navigate(url.href);
  });
}
