import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { prefersReducedMotion } from '@/lib/motion';
import { createRowEntrance } from '@/components/Home/shared/rowEntrance';
import { slideInvert } from '@/components/Home/shared/invert';

/**
 * The About section (see About.astro): each row plays its entrance once when it scrolls into view
 * (shared/rowEntrance.js), and its name row inverts (shared/invert.js) under the cursor, or, on
 * touch screens, while the row crosses the middle of the screen. Uses GSAP ScrollTrigger.
 */

gsap.registerPlugin(ScrollTrigger);

// Where a row's entrance starts: its top at this point of the screen (ScrollTrigger start)
const ENTRANCE_START = 'top 85%';
// Without a cursor, the name row is inverted while the row covers this line of the screen
const INVERT_START = 'top 50%';
const INVERT_END = 'bottom 50%';

export function initAbout() {
  const isAnimated = !prefersReducedMotion();
  const rows = [...document.querySelectorAll('[data-about-item]')];

  // Wait for the fonts: the entrance splits the text into lines
  if (isAnimated) {
    document.fonts.ready.then(() => {
      rows.forEach((row) => {
        const entrance = createRowEntrance(row, {
          name: '[data-about-name]',
          cells: '[data-about-cell]',
          text: '[data-about-text]',
          types: '[data-about-type]'
        });
        ScrollTrigger.create({ trigger: row, start: ENTRANCE_START, once: true, onEnter: () => entrance.play() });
      });
    });
  }

  const hasHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
  rows.forEach((row) => {
    const invert = row.querySelector('[data-name-row-invert]');
    if (!invert) return;
    const setInverted = (isInverted) => slideInvert(invert, isInverted, isAnimated);
    if (hasHover) {
      row.addEventListener('pointerenter', () => setInverted(true));
      row.addEventListener('pointerleave', () => setInverted(false));
    } else {
      ScrollTrigger.create({
        trigger: row,
        start: INVERT_START,
        end: INVERT_END,
        onToggle: (self) => setInverted(self.isActive)
      });
    }
  });
}
