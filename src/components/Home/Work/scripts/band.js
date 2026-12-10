/**
 * The band at the bottom of the Work section (WorkBand.astro), desktop only: the active project's
 * index and title, each rolling like a counter. Created by index.js, driven by desktop.js
 * (`rollTo`, `measure`) and by the hero's handoff (Hero/scripts/handoff.js).
 * Dependencies: GSAP + ScrollTrigger, lib/pixelText (the index breaks into pixels under the cursor).
 */
import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import { createPixelText } from '@/lib/pixelText';

gsap.registerPlugin(ScrollTrigger);

// ─── Titles ───────────────────────────────────────────────────────────────────────────────────
// Room above and below a title's ink in the band's window, in em of the title
const INK_SPACE = 0.08;

// ─── Roll ─────────────────────────────────────────────────────────────────────────────────────
// Duration of a digit's roll, in seconds
const DIGIT_ROLL_DURATION = 0.6;
// Duration of the title's roll, in seconds (a little slower than the digits)
const TITLE_ROLL_DURATION = 0.8;
// Ease of every roll
const ROLL_EASE = 'power3.out';
// The index rolls up into view once the section's top passes this point of the screen
const REVEAL_START = 'top 30%';

// ─── Pixels ───────────────────────────────────────────────────────────────────────────────────
// Block sizes of the index's pixels, coolest to hottest, in px (smaller than the hero name's BLOCKS)
const INDEX_PIXEL_BLOCKS = [4, 6, 10, 16];

/**
 * Projects are numbered from 0. -1 is before the first one (00, the hero's name) and
 * `projectCount` is the outro (no number, the next section's title). Item 0 of each strip is the
 * "before" state, so project `p` shows item `p + 1`.
 *
 * Each digit of the index and the title are a strip of items in a one-line window. A roll moves
 * each strip to the active project's item, from wherever it is: scrolling fast past a few
 * projects rolls through them smoothly. A digit's strip only has a new item when that digit
 * changes (see WorkBand.astro), so 09 to 10 rolls the tens one step and the ones one step.
 *
 * The pixels are a picture of the digits showing: drawn again before and after each roll.
 */
export function createBand(section) {
  const band = section.querySelector('[data-work-band]');
  const bandLabel = section.querySelector('[data-work-band-label]');
  const frame = section.querySelector('[data-work-frame]');
  const columnLabels = section.querySelector('[data-work-columns]');
  const index = section.querySelector('[data-work-index]');
  // One strip per digit, each item with the first state it shows (`data-from`, see WorkBand.astro)
  const digitStrips = [...index.children];
  const titleWindow = section.querySelector('[data-work-titles]');
  const titleStrip = section.querySelector('[data-work-title-strip]');
  const titles = [...section.querySelectorAll('[data-work-title]')];

  let activeProject = -1;
  let isRevealed = false;
  // Each title's ink, set by measure(): `{ top, height }` from the top of its box, INK_SPACE
  // included. Empty until then: the window takes the title's box
  let titleInks = [];
  const measuringContext = document.createElement('canvas').getContext('2d');

  // Every digit item is passed: only the ones inside the window are drawn
  const pixelIndex = createPixelText(
    section.querySelector('[data-work-index-window]'),
    [...index.querySelectorAll('[data-work-digit] > *')],
    section.querySelector('[data-work-index-cell]'),
    { hasWave: false, blocks: INDEX_PIXEL_BLOCKS }
  );
  // Measured in the loaded font
  document.fonts.ready.then(() => pixelIndex?.enable());

  /** Sizes the band and the titles to the current layout, then jumps back to the active project */
  const measure = () => {
    // The band sticks at the bottom of the screen, the frame keeps room for its label
    const bandHeight = band.offsetHeight;
    const bandLabelHeight = bandLabel.offsetHeight;
    band.style.top = `${document.documentElement.clientHeight - bandHeight}px`;
    section.style.setProperty('--band-height', `${bandLabelHeight}px`);
    // Desktop: the band starts over the column labels, at their distance from the frame's top
    const columnLabelsOffset = columnLabels.getBoundingClientRect().top - frame.getBoundingClientRect().top;
    section.style.setProperty('--band-offset', `${columnLabelsOffset}px`);

    // Every title gets the same font size: the widest one fills the window (1px less so the window
    // never cuts it) and none is taller than the index. Based on the first project's title
    titles.forEach((title) => (title.style.fontSize = ''));
    const baseFontSize = parseFloat(getComputedStyle(titles[1] ?? titles[0]).fontSize);
    const widestTitle = Math.max(...titles.map((title) => title.getBoundingClientRect().width));
    const tallestTitle = Math.max(...titles.map((title) => title.getBoundingClientRect().height));
    const indexHeight = index.parentElement.getBoundingClientRect().height;
    const scale = Math.min((titleWindow.getBoundingClientRect().width - 1) / widestTitle, indexHeight / tallestTitle);
    titles.forEach((title) => (title.style.fontSize = `${baseFontSize * scale}px`));

    // The window fits each title from its tallest letter's top to its lowest tail's bottom (g, Q,
    // J…) rather than its line box. The baseline comes from an empty inline-block appended to the
    // title, which sits on it
    const baselineProbe = document.createElement('span');
    baselineProbe.style.display = 'inline-block';
    titleInks = titles.map((title) => {
      const text = title.textContent.trim();
      if (!text) return null;

      const style = getComputedStyle(title);
      measuringContext.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const { actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent } = measuringContext.measureText(text);

      title.append(baselineProbe);
      const baseline = baselineProbe.getBoundingClientRect().bottom - title.getBoundingClientRect().top;
      baselineProbe.remove();

      const space = INK_SPACE * parseFloat(style.fontSize);
      return { top: baseline - ascent - space, height: ascent + descent + 2 * space };
    });
    rollTo(activeProject, false);
  };

  /**
   * Rolls the strips to a project. The title window takes that title's ink height.
   * `isAnimated` false: jumps there
   */
  const rollTo = (project, isAnimated) => {
    activeProject = project;
    const stateIndex = project + 1;
    const title = titles[stateIndex];
    const rollTween = { ease: ROLL_EASE, overwrite: true };

    // Cool the pixels down to the current digits, the real digits roll under them
    pixelIndex?.build();
    digitStrips.forEach((strip) => {
      const targetItem = [...strip.children].filter((item) => Number(item.dataset.from) <= stateIndex).pop();
      // Before the reveal, the strip sits one item lower: the digit waits just under the window
      const y = isRevealed ? -targetItem.offsetTop : targetItem.offsetHeight - targetItem.offsetTop;
      gsap.to(strip, { y, ...rollTween, duration: isAnimated ? DIGIT_ROLL_DURATION : 0 });
    });

    // The title lands last: the pixels then redraw the new digits. Before measure() the window
    // takes the title's box
    const ink = titleInks[stateIndex] ?? { top: 0, height: title.offsetHeight };
    gsap.to(titleStrip, {
      y: -(title.offsetTop + ink.top),
      ...rollTween,
      duration: isAnimated ? TITLE_ROLL_DURATION : 0,
      onComplete: () => pixelIndex?.build()
    });
    gsap.to(titleWindow, { height: ink.height, ...rollTween, duration: isAnimated ? TITLE_ROLL_DURATION : 0 });
  };

  // Created after `rollTo`: when the page loads past the start (refresh mid-section), ScrollTrigger
  // calls onEnter right away, during create
  const reveal = (isShown) => {
    isRevealed = isShown;
    rollTo(activeProject, true);
  };
  ScrollTrigger.create({
    trigger: section,
    start: REVEAL_START,
    onEnter: () => reveal(true),
    onLeaveBack: () => reveal(false)
  });

  return { measure, rollTo };
}
