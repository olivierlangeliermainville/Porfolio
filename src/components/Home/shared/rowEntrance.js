import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { typeIn } from '@/composables/useTypeIn';

gsap.registerPlugin(SplitText);

/**
 * The entrance of a row of cells, shared by the Capabilities and About sections: its name row
 * draws in from the left, its cells open from the top one after the other, its labels type in, its
 * text rises line by line and its info rows slide down into place. Each part is an optional
 * selector inside the row. Returns a paused timeline: add to it, then play it. Call it once the
 * fonts are loaded, since the text lines are measured with them.
 *
 * @example
 * const timeline = createRowEntrance(row, { name: '[data-name]', cells: '[data-cell]', text: '[data-text]' });
 * ScrollTrigger.create({ trigger: row, start: 'top 75%', once: true, onEnter: () => timeline.play() });
 */

// Each part: when it starts in the timeline, how long each element takes, the gap between
// elements and the ease. Times in seconds
// Name row: wipes in from the left
const NAME = { start: 0, duration: 0.8, ease: 'expo.inOut' };
// Cells: open from the top, one after the other
const CELLS = { start: 0.2, duration: 0.9, stagger: 0.08, ease: 'expo.out' };
// Text: each line rises out of its mask
const LINES = { start: 0.5, duration: 0.8, stagger: 0.06, ease: 'expo.out' };
// Info rows: slide down into place
const INFO_ROWS = { start: 0.7, duration: 0.6, stagger: 0.05, ease: 'expo.out' };
// Labels: type in one after the other, each one character by character
const LABELS = { start: 0.5, gap: 0.1, charStagger: 0.015 };

const CLIP_SHOWN = 'inset(0% 0% 0% 0%)';

export function createRowEntrance(row, { name, cells, text, rows, types } = {}) {
  const textElements = text ? [...row.querySelectorAll(text)] : [];
  // Reverted to plain text once in, so it reflows on resize
  const splits = textElements.map((element) => SplitText.create(element, { type: 'lines', mask: 'lines' }));
  const timeline = gsap.timeline({ paused: true, onComplete: () => splits.forEach((split) => split.revert()) });

  if (name) {
    timeline.fromTo(
      row.querySelectorAll(name),
      { clipPath: 'inset(0% 100% 0% 0%)' },
      { clipPath: CLIP_SHOWN, duration: NAME.duration, ease: NAME.ease, clearProps: 'clipPath' },
      NAME.start
    );
  }

  if (cells) {
    timeline.fromTo(
      row.querySelectorAll(cells),
      { clipPath: 'inset(0% 0% 100% 0%)' },
      {
        clipPath: CLIP_SHOWN,
        duration: CELLS.duration,
        stagger: CELLS.stagger,
        ease: CELLS.ease,
        clearProps: 'clipPath'
      },
      CELLS.start
    );
  }

  splits.forEach((split) =>
    timeline.from(
      split.lines,
      { yPercent: 100, duration: LINES.duration, stagger: LINES.stagger, ease: LINES.ease },
      LINES.start
    )
  );

  if (rows) {
    timeline.fromTo(
      row.querySelectorAll(rows),
      { yPercent: -100, clipPath: 'inset(100% 0% 0% 0%)' },
      {
        yPercent: 0,
        clipPath: CLIP_SHOWN,
        duration: INFO_ROWS.duration,
        stagger: INFO_ROWS.stagger,
        ease: INFO_ROWS.ease
      },
      INFO_ROWS.start
    );
  }

  if (types) {
    row.querySelectorAll(types).forEach((label, labelIndex) => {
      const labelStart = LABELS.start + labelIndex * LABELS.gap;
      timeline.add(typeIn(label, { stagger: LABELS.charStagger }), labelStart);
    });
  }

  return timeline;
}
