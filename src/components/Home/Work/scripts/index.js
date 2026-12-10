/**
 * Entry point of the Work section (Work.astro). Creates the band (band.js), then runs the desktop
 * layout (desktop.js) or the mobile one (mobile.js) depending on the screen width.
 * gsap.matchMedia() reverts each layout's triggers and tweens when the breakpoint is crossed.
 */
import gsap from 'gsap';
import { createBand } from './band';
import { initDesktop } from './desktop';
import { initMobile } from './mobile';

// Tailwind's `md` breakpoint
const DESKTOP_QUERY = '(min-width: 768px)';
const MOBILE_QUERY = '(max-width: 767px)';

export function initWork() {
  const section = document.querySelector('[data-work]');
  if (!section) return;

  const band = createBand(section);
  gsap.matchMedia().add(DESKTOP_QUERY, () => initDesktop(section, band));
  gsap.matchMedia().add(MOBILE_QUERY, () => initMobile(section));
}
