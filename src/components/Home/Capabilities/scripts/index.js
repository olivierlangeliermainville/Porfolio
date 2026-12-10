/**
 * Capabilities section (Capabilities.astro): the scroll-driven cylinder roll, each category's
 * entrance as it comes into view, and the name row inverting on hover (or mid-screen on touch).
 * Uses canvas.js (WebGL roll, where the browser supports HTML-in-canvas) and roll.js (cylinder math
 * and CSS fallback), plus the shared row entrance and invert helpers.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { prefersReducedMotion } from '@/lib/motion';
import { typeIn } from '@/composables/useTypeIn';
import { slideInvert } from '@/components/Home/shared/invert';
import { createRowEntrance } from '@/components/Home/shared/rowEntrance';
import { createCapabilitiesCanvas } from './canvas';
import { ROLL_RANGE, createCapabilitiesRoll } from './roll';

gsap.registerPlugin(ScrollTrigger);

// ─── Figure count-up ──────────────────────────────────────────────────────────────────────────
// Length of the count from 0 to the figure's number, in s
const FIGURE_COUNT_DURATION = 1.2;
const FIGURE_COUNT_EASE = 'power2.out';
// When the figure starts (counting or typing) in the row's entrance timeline, in s
const FIGURE_START = 0.6;

// ─── Triggers ─────────────────────────────────────────────────────────────────────────────────
// A category plays its entrance when its top reaches this point of the screen
const ENTRANCE_START = 'top 75%';

export function initCapabilities() {
  const section = document.querySelector('#capabilities');
  if (!section) return;
  const canAnimate = !prefersReducedMotion();

  // ------ ROLL ---------------------------------------------------------------------------------
  // The canvas must be created first: it moves the section's children into itself, so everything
  // measured afterwards (roll, ScrollTriggers) sees the final layout. Without HTML-in-canvas
  // support it returns null and roll.js turns each [data-roll] element in CSS instead.
  if (canAnimate) {
    const canvasLayer = createCapabilitiesCanvas(section);
    const roll = createCapabilitiesRoll(section, { rollsItems: !canvasLayer });

    // Drawn on every tick while the cylinder can be on screen, then until draw() returns null
    // (the cylinder has left the screen) so the last frame lays everything flat again.
    let isInRollRange = false;
    const draw = () => {
      const cylinder = roll.draw();
      canvasLayer?.draw(cylinder);
      if (!isInRollRange && !cylinder) gsap.ticker.remove(draw);
    };

    ScrollTrigger.create({
      trigger: section,
      ...ROLL_RANGE,
      onToggle: (self) => {
        isInRollRange = self.isActive;
        // Remove first so it's never added twice
        gsap.ticker.remove(draw);
        gsap.ticker.add(draw);
      },
      onRefresh: () => {
        roll.measure();
        draw();
      }
    });
  }

  // ------ ACTIVE NAME ROW ----------------------------------------------------------------------
  const categories = [...document.querySelectorAll('[data-capability]')];
  const invertLayers = categories.map((category) => category.querySelector('[data-name-row-invert]'));

  const setActive = (index, isActive) => {
    if (categories[index].hasAttribute('data-active') === isActive) return;
    categories[index].toggleAttribute('data-active', isActive);
    slideInvert(invertLayers[index], isActive, !prefersReducedMotion());
  };

  // ------ ENTRANCE -----------------------------------------------------------------------------
  // Each category plays once as it comes into view: name row, cells, labels, text lines and info
  // rows (shared/rowEntrance), plus its figure, which counts up if it starts with a number and
  // types in otherwise.
  if (canAnimate) {
    // Text lines are split with the real font, so wait for it
    document.fonts.ready.then(() => {
      categories.forEach((category) => {
        const figure = category.querySelector('[data-capability-figure]');
        const timeline = createRowEntrance(category, {
          name: '[data-capability-name]',
          cells: '[data-capability-cell]',
          text: '[data-capability-text]',
          rows: '[data-capability-row]',
          types: '[data-capability-type]'
        });

        // "12+" → number "12", unit "+"
        const [, number, unit] = /^(\d+)(.*)$/.exec(figure.textContent.trim()) ?? [];
        if (number) {
          const counter = { value: 0 };
          figure.textContent = `0${unit}`;
          timeline.to(
            counter,
            {
              value: Number(number),
              duration: FIGURE_COUNT_DURATION,
              ease: FIGURE_COUNT_EASE,
              onUpdate: () => (figure.textContent = `${Math.round(counter.value)}${unit}`)
            },
            FIGURE_START
          );
        } else {
          timeline.add(typeIn(figure), FIGURE_START);
        }

        ScrollTrigger.create({ trigger: category, start: ENTRANCE_START, once: true, onEnter: () => timeline.play() });
      });
    });
  }

  // With a mouse: active under the cursor. Without: active while crossing the middle of the screen
  const hasHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
  categories.forEach((category, index) => {
    if (hasHover) {
      category.addEventListener('pointerenter', () => setActive(index, true));
      category.addEventListener('pointerleave', () => setActive(index, false));
    } else {
      ScrollTrigger.create({
        trigger: category,
        start: 'top 50%',
        end: 'bottom 50%',
        markers: true,
        onToggle: (self) => setActive(index, self.isActive)
      });
    }
  });
}
