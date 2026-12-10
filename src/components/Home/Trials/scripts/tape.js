import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createPixels, getPixelSize } from '@/lib/pixels';
import { createTape } from '@/components/Home/Work/scripts/tape';

gsap.registerPlugin(ScrollTrigger);

/**
 * Desktop only: a trial page's media (pages/trials/[slug].astro) as a roll of tape, in color,
 * reusing the Work tape (Work/scripts/tape.js). The frame sticks to the screen and the scroll pulls
 * each media to its middle line: only that one is sharp, the others pixelate with their distance
 * (lib/pixels). The section is sized so the scroll goes from the first media to the last.
 * Mobile: a plain list, nothing to do.
 */

// Flat tape above and below the middle line, in column widths: room for the media on it
const FLAT_LENGTH = 0.3;
// How far past the bends a media is fully gone, in roll radii (Work uses 0.8). Lower = sooner
const PIXEL_OUT = 0.45;
// Distance from the middle line over which a media goes from sharp to fully pixelated, in px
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
      flatAbove: FLAT_LENGTH,
      flatBelow: FLAT_LENGTH,
      pixelOut: PIXEL_OUT
    });

    // In px from the list's top: the first media's center, and the scroll from it to the last one's
    let firstCenter = 0;
    let scrollLength = 0;
    const getCenter = (item) => item.offsetTop + item.offsetHeight / 2;

    const layout = () => {
      firstCenter = getCenter(items[0]);
      scrollLength = getCenter(items[items.length - 1]) - firstCenter;
      section.style.height = `${frame.clientHeight + scrollLength}px`;
      pixels.reset();
      tape?.resize();
    };

    // Moves the list so the scrolled-to media sits on the middle line, pixelates the others by
    // their distance from it, then draws the tape over them
    const draw = () => {
      const frameMiddle = frame.clientHeight / 2;
      const scrolled = gsap.utils.clamp(0, scrollLength, -section.getBoundingClientRect().top);
      gsap.set(list, { y: frameMiddle - firstCenter - scrolled });

      const middleLineY = frame.getBoundingClientRect().top + frameMiddle;
      items.forEach((item, itemIndex) => {
        const box = item.getBoundingClientRect();
        // 0 when the line crosses the media, else the gap between them
        const distance = Math.max(0, box.top - middleLineY, middleLineY - box.bottom);
        const pixelMix = Math.min(1, distance / PIXEL_RAMP);
        pixels.draw(itemIndex, getPixelSize(distance, pixelMix), box.width);
      });

      tape?.draw(frameMiddle, frame.clientHeight);
    };

    layout();
    draw();
    // Redraw every frame while on screen: the videos play and the cursor heats the pixels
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
