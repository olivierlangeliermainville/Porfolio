import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { createPixelText } from '@/lib/pixelText';

gsap.registerPlugin(ScrollTrigger, SplitText);

/**
 * Desktop: the hero hands its name over to Work (Hero.astro, Work/WorkBand.astro), in pixels.
 * Nothing moves: over the scroll from the top of the page to Work's start, the hero's name breaks
 * into pixels until it's gone, and the same name, the first title of Work's band at the bottom of
 * the screen (00), comes in from pixels (lib/pixelText's dissolve, top rows first). Once the name
 * is gone, the empty hero band closes on its middle line, like it opened, backwards. Then the band
 * rolls to the first project as usual (Work/scripts/band.js). Scrolling back up plays it backwards.
 */

// The shares of that scroll over which the hero's name goes, and the band's title comes in.
// Overlapping: for a moment, both are in pixels
const NAME_OUT = [0, 0.4];
const TITLE_IN = [0.25, 0.7];
// The empty band closing, and opening again on the way back up (like it opens, Hero.astro)
const CLOSE_DURATION = 0.4;

const { clamp } = gsap.utils;

/**
 * @param container the hero's band, closed once the name is gone
 * @param pixelName the hero's name in pixels (Hero.astro)
 * @returns a cleanup: both names and the band as they were
 */
export function createHeroHandoff(container, pixelName) {
  const work = document.querySelector('[data-work]');
  // The band's first title: the hero's name (WorkBand.astro)
  const title = work?.querySelector('[data-work-title]');
  if (!work || !title || !pixelName) return () => {};

  // Its letters drawn in pixels, in a box of its own: they roll with it
  const split = SplitText.create(title, { type: 'chars' });
  Object.assign(title.style, { position: 'relative', isolation: 'isolate' });
  const pixelTitle = createPixelText(title, split.chars, title, { hasWave: false });
  pixelTitle?.enable();

  let isClosed = false;
  gsap.set(container, { clipPath: 'inset(0% 0% 0% 0%)' });

  const update = (progress) => {
    const nameOut = clamp(0, 1, (progress - NAME_OUT[0]) / (NAME_OUT[1] - NAME_OUT[0]));
    pixelName.dissolve(nameOut);
    pixelTitle?.dissolve(1 - clamp(0, 1, (progress - TITLE_IN[0]) / (TITLE_IN[1] - TITLE_IN[0])));

    if (nameOut >= 1 === isClosed) return;
    isClosed = nameOut >= 1;
    gsap.to(container, {
      clipPath: isClosed ? 'inset(50% 0% 50% 0%)' : 'inset(0% 0% 0% 0%)',
      duration: CLOSE_DURATION,
      ease: isClosed ? 'expo.in' : 'expo.out',
      overwrite: true
    });
  };

  const trigger = ScrollTrigger.create({
    start: 0,
    endTrigger: work,
    end: 'top top',
    // The band sizes its titles on refresh, first (Work's triggers are created before this one)
    onRefresh: (self) => {
      pixelTitle?.build();
      update(self.progress);
    },
    onUpdate: (self) => update(self.progress)
  });

  return () => {
    trigger.kill();
    pixelName.dissolve(0);
    gsap.set(container, { clearProps: 'clipPath' });
    split.revert();
    // Not its font-size, set by the band
    Object.assign(title.style, { position: '', isolation: '', color: '' });
  };
}
