/**
 * Desktop scroll handoff from the hero's name to Work's band (Hero.astro -> Work/WorkBand.astro).
 * Nothing moves: from the top of the page to Work's start, the hero's name breaks into pixels until
 * it's gone, while the band's first title (00, the same name) comes in from pixels, top rows first.
 * Once the name is gone, the empty hero band closes on its middle line. Scrolling up plays it back.
 * Used by scripts/index.js through gsap.matchMedia; depends on lib/pixelText and ScrollTrigger.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { createPixelText } from '@/lib/pixelText';

gsap.registerPlugin(ScrollTrigger, SplitText);

// Scroll progress ranges (0 = top of the page, 1 = Work's top at the top of the screen).
// They overlap: for a moment, both names are in pixels
// The hero's name dissolving out
const NAME_OUT_START = 0;
const NAME_OUT_END = 0.4;
// Work's first title resolving in
const TITLE_IN_START = 0.25;
const TITLE_IN_END = 0.7;

// The empty hero band closing (and opening again on the way back up), in seconds
const BAND_CLOSE_DURATION = 0.4;

const BAND_OPEN_CLIP = 'inset(0% 0% 0% 0%)';
const BAND_CLOSED_CLIP = 'inset(50% 0% 50% 0%)';

const { clamp, normalize } = gsap.utils;

/**
 * @param band the hero's band, closed once the name is gone
 * @param pixelName the hero's name in pixels (scripts/index.js)
 * @returns a cleanup that puts both names and the band back as they were
 */
export function createHeroHandoff(band, pixelName) {
  const work = document.querySelector('[data-work]');
  // The band's first title: the hero's name (WorkBand.astro)
  const title = work?.querySelector('[data-work-title]');
  if (!work || !title || !pixelName) return () => {};

  // The title's letters drawn in pixels, in a box of its own, so they roll with the band
  const split = SplitText.create(title, { type: 'chars' });
  Object.assign(title.style, { position: 'relative', isolation: 'isolate' });
  const pixelTitle = createPixelText(title, split.chars, title, { hasWave: false });
  pixelTitle?.enable();

  let isBandClosed = false;
  gsap.set(band, { clipPath: BAND_OPEN_CLIP });

  const update = (scrollProgress) => {
    // 0 = whole, 1 = fully dissolved
    const nameDissolve = clamp(0, 1, normalize(NAME_OUT_START, NAME_OUT_END, scrollProgress));
    const titleResolve = clamp(0, 1, normalize(TITLE_IN_START, TITLE_IN_END, scrollProgress));
    pixelName.dissolve(nameDissolve);
    pixelTitle?.dissolve(1 - titleResolve);

    // Close the band once the name is gone, open it again as soon as it comes back
    const shouldClose = nameDissolve >= 1;
    if (shouldClose === isBandClosed) return;
    isBandClosed = shouldClose;
    gsap.to(band, {
      clipPath: isBandClosed ? BAND_CLOSED_CLIP : BAND_OPEN_CLIP,
      duration: BAND_CLOSE_DURATION,
      ease: isBandClosed ? 'expo.in' : 'expo.out',
      overwrite: true
    });
  };

  const trigger = ScrollTrigger.create({
    start: 0,
    endTrigger: work,
    end: 'top top',
    // Work's band sizes its titles on refresh first (its triggers are created before this one)
    onRefresh: (self) => {
      pixelTitle?.build();
      update(self.progress);
    },
    onUpdate: (self) => update(self.progress)
  });

  return () => {
    trigger.kill();
    pixelName.dissolve(0);
    gsap.set(band, { clearProps: 'clipPath' });
    split.revert();
    // Not its font-size, which the band sets
    Object.assign(title.style, { position: '', isolation: '', color: '' });
  };
}
