import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createPixels, getPixelSize } from '@/lib/pixels';
import { createTape } from './Work/scripts/tape';

gsap.registerPlugin(ScrollTrigger);

/**
 * Desktop: a trial's media (pages/trials/[slug].astro) as the Work's roll of tape (Work/scripts/
 * tape.js), in color. Its frame sticks to the screen, the scroll pulls the tape through it: the
 * media on the screen's middle line is flat, the passed ones bend away at the top, the upcoming
 * ones are still wound on the roll at the bottom. The section is as tall as the screen plus the
 * way from the first media's center to the last's, so each one comes to the middle in turn.
 * Only the media on the middle line is sharp: the others pixelate with their distance from it
 * (lib/pixels), coming in and going out, then break apart on the bends.
 * Mobile: a plain list.
 */

// The flat tape over and under the middle line, in column widths: room for the media on it
const FLAT = 0.3;
// How far past the bends the media are gone, in roll radii (the Work's: 0.8). Lower = sooner
const PIXEL_OUT = 0.45;
// Over this many px from the middle line, a media goes from sharp to the full pixels of its
// distance (lib/pixels): it starts pixelating as soon as it leaves the line
const PIXEL_RAMP = 120;

export function initTrialTape() {
  const section = document.querySelector('[data-trial-tape]');
  if (!section) return;

  gsap.matchMedia().add('(min-width: 768px)', () => {
    const frame = section.querySelector('[data-trial-tape-frame]');
    const list = section.querySelector('[data-trial-tape-list]');
    const items = [...list.children];

    const pixels = createPixels(items);
    const tape = createTape(list, items, () => 0, {
      frame,
      flatAbove: FLAT,
      flatBelow: FLAT,
      pixelOut: PIXEL_OUT
    });

    // The first media's center from the list's top, and the way to the last one's
    let firstCenter = 0;
    let travel = 0;
    const getCenter = (item) => item.offsetTop + item.offsetHeight / 2;

    const layout = () => {
      firstCenter = getCenter(items[0]);
      travel = getCenter(items[items.length - 1]) - firstCenter;
      section.style.height = `${frame.clientHeight + travel}px`;
      pixels.reset();
      tape?.resize();
    };

    // The media at the scroll's point on the middle line, pixelated away from it, then the tape
    // drawn over them
    const draw = () => {
      const middle = frame.clientHeight / 2;
      const scrolled = gsap.utils.clamp(0, travel, -section.getBoundingClientRect().top);
      gsap.set(list, { y: middle - firstCenter - scrolled });
      const line = frame.getBoundingClientRect().top + middle;
      items.forEach((item, i) => {
        const box = item.getBoundingClientRect();
        const distance = Math.max(0, box.top - line, line - box.bottom);
        pixels.draw(i, getPixelSize(distance, Math.min(1, distance / PIXEL_RAMP)), box.width);
      });
      tape?.draw(middle, frame.clientHeight);
    };

    layout();
    draw();
    // Every frame while it's on screen: the videos play, the cursor heats the pixels
    ScrollTrigger.create({
      trigger: section,
      start: 'top bottom',
      end: 'bottom top',
      onRefreshInit: layout,
      onToggle: (self) => (self.isActive ? gsap.ticker.add(draw) : gsap.ticker.remove(draw))
    });

    return () => {
      gsap.ticker.remove(draw);
      tape?.destroy();
      pixels.destroy();
      gsap.set(list, { clearProps: 'transform' });
      section.style.height = '';
    };
  });
}
