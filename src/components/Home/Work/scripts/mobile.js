/**
 * Mobile layout of the Work section (WorkMobile.astro), run by index.js inside gsap.matchMedia().
 * The project whose block crosses the middle of the screen is active: its name row inverts and its
 * media turn to color (CSS, from `data-active`). The other media are pixelated, more with their
 * distance from the middle. Also keeps each carousel's "01 / 03" counter up to date.
 * Dependencies: GSAP + ScrollTrigger, lib/pixels, shared/invert. Returns the cleanup.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { padNumber } from '@/lib/format';
import { prefersReducedMotion } from '@/lib/motion';
import { addColorSwitch, createPixels, getPixelSize } from '@/lib/pixels';
import { markActive } from '@/components/Home/shared/invert';

// A carousel counts as scrolled to the end within this many px of it
const CAROUSEL_END_TOLERANCE = 1;

/**
 * Projects are numbered from 0. -1 is before the first one, `projectCount` after the last one.
 * A new switch cuts the one playing.
 */
export function initMobile(section) {
  const projectBlocks = [...section.querySelectorAll('[data-work-mobile-project]')];
  // The inverted copy of each project's name row (shared/NameRow.astro)
  const nameInverts = projectBlocks.map((block) => block.querySelector('[data-name-row-invert]'));
  const mediaItems = [...section.querySelectorAll('[data-work-mobile-media-item]')];
  const projectCount = projectBlocks.length;
  // The active line: the middle of the screen, like in Trials
  const getActiveLineY = () => window.innerHeight / 2;

  // Each project has a pixel mix: 1 pixelated, 0 sharp
  const pixels = createPixels(mediaItems);
  const projectOfMedia = mediaItems.map((item) => projectBlocks.findIndex((block) => block.contains(item)));
  const pixelMixes = projectBlocks.map(() => ({ value: 1 }));

  /** Blocks grow with the media's distance from the line, and shrink as its project's mix goes to 0 */
  const drawPixels = () => {
    const lineY = getActiveLineY();
    mediaItems.forEach((item, mediaIndex) => {
      const mix = pixelMixes[projectOfMedia[mediaIndex]]?.value ?? 1;
      const { top, bottom, width } = item.getBoundingClientRect();
      const distanceFromLine = Math.max(0, top - lineY, lineY - bottom);
      pixels.draw(mediaIndex, getPixelSize(distanceFromLine, mix), width);
    });
  };

  let activeIndex = -1;
  let switchTimeline;

  /** The last block whose top passed the line, or `projectCount` once the last one's bottom passed it too */
  const getProjectOnLine = () => {
    const lineY = getActiveLineY();
    const passedCount = projectBlocks.filter((block) => block.getBoundingClientRect().top <= lineY).length;
    const isPastLast =
      passedCount === projectCount && projectBlocks[projectCount - 1].getBoundingClientRect().bottom < lineY;

    return isPastLast ? projectCount : passedCount - 1;
  };

  const switchActiveProject = (index, animate) => {
    switchTimeline?.kill();
    activeIndex = index;

    const isAnimated = animate && !prefersReducedMotion();
    markActive(projectBlocks, nameInverts, index);
    // Only the active project's videos play (the desktop layout's ones stay paused here)
    section.querySelectorAll('video').forEach((video) => {
      if (projectBlocks[index]?.contains(video)) video.play().catch(() => {});
      else video.pause();
    });

    switchTimeline = gsap.timeline().addLabel('switch');
    // The pixels resolve together with the CSS color: quick out for the others, smooth in for the active one
    addColorSwitch(switchTimeline, pixelMixes, index, isAnimated, (isColor) => ({
      value: isColor ? 0 : 1,
      onUpdate: drawPixels
    }));

    if (!animate) switchTimeline.progress(1);
  };

  // The counter under each carousel: the media snapped to the start. Near the end of the row the
  // last ones can't reach the start, so the last one counts once the row is scrolled to the end
  const removeCarouselListeners = projectBlocks.flatMap((block) => {
    const carousel = block.querySelector('[data-work-mobile-carousel]');
    const counter = block.querySelector('[data-work-mobile-count]');
    if (!carousel || !counter) return [];

    const carouselItems = [...carousel.children];
    const updateCounter = () => {
      const maxScroll = carousel.scrollWidth - carousel.clientWidth;
      const isAtEnd = carousel.scrollLeft >= maxScroll - CAROUSEL_END_TOLERANCE;
      // Where the items snap, on screen: the row's left plus its scroll padding
      const snapX =
        carousel.getBoundingClientRect().left + parseFloat(getComputedStyle(carousel).scrollPaddingLeft || '0');
      const distancesToSnap = carouselItems.map((item) => Math.abs(item.getBoundingClientRect().left - snapX));
      const shownIndex = isAtEnd ? carouselItems.length - 1 : distancesToSnap.indexOf(Math.min(...distancesToSnap));
      counter.textContent = padNumber(shownIndex + 1);
    };
    carousel.addEventListener('scroll', updateCounter, { passive: true });
    return [() => carousel.removeEventListener('scroll', updateCounter)];
  });

  const trigger = ScrollTrigger.create({
    trigger: section,
    start: 'top bottom',
    end: 'bottom top',
    onRefresh: () => {
      pixels.reset();
      switchActiveProject(getProjectOnLine(), false);
      drawPixels();
    },
    onUpdate: () => {
      drawPixels();
      const projectOnLine = getProjectOnLine();
      if (projectOnLine !== activeIndex) switchActiveProject(projectOnLine, true);
    }
  });

  return () => {
    trigger.kill();
    switchTimeline?.kill();
    markActive(projectBlocks, nameInverts, -1);
    pixels.destroy();
    removeCarouselListeners.forEach((removeListener) => removeListener());
  };
}
