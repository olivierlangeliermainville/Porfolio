import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { prefersReducedMotion } from '@/lib/motion';
import { formatIndex } from '@/lib/format';
import { createPixels } from '@/lib/pixels';
import { navigate } from '@/lib/pageTransition';
import { slideInvert } from '@/components/Home/shared/invert';

gsap.registerPlugin(ScrollTrigger);

/**
 * The trial cards of the home page (Trials.astro). An active card inverts its name row and flips
 * through its media in pixels (lib/pixels): with a mouse the cursor's x picks the media, without
 * one (or focused) it steps through them on a timer. A click breaks the media into big blocks while
 * the page cover draws down (lib/pageTransition), then opens the trial's page.
 */

// ─── Flip ───────────────────────────────────────────────────────────────────────────────────
// Without a mouse, or focused: how long each media stays before the next one, in ms
const STEP_DURATION = 1400;
// Block size the shown media breaks into before the next one appears, in screen px
const FLIP_BLOCK_SIZE = 28;
// Breaking up the shown media, in seconds
const FLIP_OUT_DURATION = 0.2;
const FLIP_OUT_EASE = 'power2.in';
// Resolving the next media back to sharp, in seconds
const FLIP_IN_DURATION = 0.5;
const FLIP_IN_EASE = 'power2.out';

// ─── Leave (click) ──────────────────────────────────────────────────────────────────────────
// Block size the shown media breaks into while the page cover draws down, in screen px
const LEAVE_BLOCK_SIZE = 64;
// Duration of that break-up, in seconds
const LEAVE_DURATION = 0.5;
const LEAVE_EASE = 'power2.in';

// ─── Video poster ───────────────────────────────────────────────────────────────────────────
// Frame each video rests on until it's shown (the first frames are often blank)
const POSTER_FRAME = 20;
// Assumed frame rate, in frames per second: the real one isn't known in the page
const VIDEO_FPS = 30;

export function initTrials() {
  const section = document.querySelector('[data-trials]');
  if (!section) return;

  // Every media of every card, in page order: one pixels canvas each
  const allFrames = [...section.querySelectorAll('[data-trial-frame]')];
  // Current block size of each frame, in screen px: 0 = sharp, more while flipping
  const blockSizes = allFrames.map(() => 0);
  const pixels = createPixels(allFrames, { cursor: false });
  const drawFrame = (frameIndex) =>
    pixels.draw(frameIndex, blockSizes[frameIndex], allFrames[frameIndex].getBoundingClientRect().width);

  const cards = [...section.querySelectorAll('[data-trial]')].map((element) => {
    const cardFrames = [...element.querySelectorAll('[data-trial-frame]')];
    return {
      element,
      invert: element.querySelector('[data-name-row-invert]'),
      mediaBox: element.querySelector('[data-trial-media]'),
      counter: element.querySelector('[data-trial-count]'),
      bars: [...element.querySelectorAll('[data-trial-bar]')],
      // Position of each of its media in `allFrames`
      frameIndexes: cardFrames.map((frame) => allFrames.indexOf(frame)),
      videos: cardFrames.map((frame) => frame.querySelector('video')),
      // The media shown, and the one it's flipping to (indexes within the card)
      shownIndex: 0,
      targetIndex: 0,
      // 'out' while the shown media breaks up, 'in' while the next one resolves, null when idle
      flipPhase: null,
      flipTween: null,
      stepTimer: 0
    };
  });

  // Videos wait paused on their poster frame until their card is active
  cards.forEach((card) =>
    card.videos.forEach((video) => {
      if (!video) return;
      video.autoplay = false;
      video.pause();
      const showPoster = () => {
        video.currentTime = Math.min(POSTER_FRAME / VIDEO_FPS, video.duration || Infinity);
      };
      if (video.readyState >= 1) showPoster();
      else video.addEventListener('loadedmetadata', showPoster, { once: true });
    })
  );

  const isActive = (card) => card.element.hasAttribute('data-active');

  /** Shows the card's media `mediaIndex` in place of the current one, right away */
  const swap = (card, mediaIndex) => {
    const fromFrame = card.frameIndexes[card.shownIndex];
    const toFrame = card.frameIndexes[mediaIndex];

    allFrames[fromFrame].classList.add('invisible');
    card.videos[card.shownIndex]?.pause();
    blockSizes[fromFrame] = 0;
    drawFrame(fromFrame);

    allFrames[toFrame].classList.remove('invisible');
    if (isActive(card)) card.videos[mediaIndex]?.play().catch(() => {});

    card.bars[card.shownIndex]?.toggleAttribute('data-current', false);
    card.bars[mediaIndex]?.toggleAttribute('data-current', true);
    card.shownIndex = mediaIndex;
    if (card.counter) card.counter.textContent = formatIndex(mediaIndex);
  };

  /** Tweens a frame's block size to `blockSize`, redrawing it on every update */
  const tweenBlockSize = (frameIndex, blockSize, duration, ease, onComplete) => {
    const proxy = { size: blockSizes[frameIndex] };
    return gsap.to(proxy, {
      size: blockSize,
      duration,
      ease,
      onUpdate: () => {
        blockSizes[frameIndex] = proxy.size;
        drawFrame(frameIndex);
      },
      onComplete
    });
  };

  /**
   * Flips the card to its media `mediaIndex` in pixels. Asked again mid-flip: while breaking up it
   * just retargets; while resolving it breaks up again from where it is. Fast scrubs skip the
   * media in between.
   */
  const flipTo = (card, mediaIndex) => {
    card.targetIndex = mediaIndex;
    if (card.flipPhase === 'out') return;
    if (card.flipPhase === null && mediaIndex === card.shownIndex) return;
    card.flipTween?.kill();

    if (prefersReducedMotion()) {
      card.flipPhase = null;
      swap(card, mediaIndex);
      return;
    }

    card.flipPhase = 'out';
    const shownFrame = card.frameIndexes[card.shownIndex];
    card.flipTween = tweenBlockSize(shownFrame, FLIP_BLOCK_SIZE, FLIP_OUT_DURATION, FLIP_OUT_EASE, () => {
      if (card.targetIndex !== card.shownIndex) swap(card, card.targetIndex);

      const nextFrame = card.frameIndexes[card.shownIndex];
      blockSizes[nextFrame] = Math.max(blockSizes[nextFrame], FLIP_BLOCK_SIZE);
      card.flipPhase = 'in';
      card.flipTween = tweenBlockSize(nextFrame, 0, FLIP_IN_DURATION, FLIP_IN_EASE, () => {
        card.flipPhase = null;
        card.flipTween = null;
        // The target changed while resolving: flip again
        if (card.targetIndex !== card.shownIndex) flipTo(card, card.targetIndex);
      });
    });
  };

  /** Turns a card on or off. `step`: when on, cycle through its media on a timer */
  const setActive = (card, active, { step = false } = {}) => {
    if (isActive(card) === active) return;
    card.element.toggleAttribute('data-active', active);
    slideInvert(card.invert, active, !prefersReducedMotion());
    clearInterval(card.stepTimer);

    if (active) {
      card.videos[card.shownIndex]?.play().catch(() => {});
      const mediaCount = card.frameIndexes.length;
      if (step && mediaCount > 1 && !prefersReducedMotion()) {
        card.stepTimer = window.setInterval(() => flipTo(card, (card.targetIndex + 1) % mediaCount), STEP_DURATION);
      }
    } else {
      card.videos[card.shownIndex]?.pause();
      flipTo(card, 0); // back to its cover
    }
  };

  // Back from a trial page via the browser cache: the card left in pixels resolves to sharp again
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    cards.forEach((card) => {
      if (card.flipPhase !== 'out') return;
      card.flipPhase = null;
      const shownFrame = card.frameIndexes[card.shownIndex];
      card.flipTween = tweenBlockSize(shownFrame, 0, FLIP_IN_DURATION, FLIP_IN_EASE, () => (card.flipTween = null));
    });
  });

  // With a mouse: active under the cursor, its x picks the media. Without: active while crossing
  // the middle of the screen. Focused: active either way
  const hasHover = matchMedia('(hover: hover) and (pointer: fine)').matches;

  cards.forEach((card) => {
    // Plain left click: break the media up and cover the page before leaving. With a modifier
    // (new tab...), the browser handles it
    card.element.addEventListener('click', (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      clearInterval(card.stepTimer);
      card.flipTween?.kill();
      card.flipPhase = 'out'; // blocks any further flip (see flipTo)
      if (!prefersReducedMotion()) {
        tweenBlockSize(card.frameIndexes[card.shownIndex], LEAVE_BLOCK_SIZE, LEAVE_DURATION, LEAVE_EASE, () => {});
      }
      navigate(card.element.href);
    });

    card.element.addEventListener('focus', () => setActive(card, true, { step: true }));
    card.element.addEventListener('blur', () => setActive(card, false));

    if (hasHover) {
      card.element.addEventListener('pointerenter', () => setActive(card, true));
      card.element.addEventListener('pointerleave', () => setActive(card, false));
      // Each media owns an equal slice of the width, left to right
      card.element.addEventListener('pointermove', (event) => {
        const box = (card.mediaBox ?? card.element).getBoundingClientRect();
        const progress = gsap.utils.clamp(0, 0.9999, gsap.utils.normalize(box.left, box.right, event.clientX));
        flipTo(card, Math.floor(progress * card.frameIndexes.length));
      });
    } else {
      ScrollTrigger.create({
        trigger: card.element,
        start: 'top 50%',
        end: 'bottom 50%',
        onToggle: (self) => setActive(card, self.isActive, { step: true })
      });
    }
  });

  // After a resize: measure the pixels again and redraw every frame
  ScrollTrigger.create({
    trigger: section,
    onRefresh: () => {
      pixels.reset();
      allFrames.forEach((_, frameIndex) => drawFrame(frameIndex));
    }
  });
}
