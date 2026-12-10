/**
 * Desktop layout of the Work section (Work.astro), run by index.js inside gsap.matchMedia().
 * The scroll raises the active line, slides the names and media past it, grows and pixelates the
 * media around it, and switches the active project (info, band, color) as media cross it.
 * Also: the column labels' intro, clicking or dragging the names to scroll, the hover accent.
 * Dependencies: GSAP + ScrollTrigger, band.js, tape.js, lib/pixels, shared/invert, smooth scroll.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { scrollToY } from '@/composables/useSmoothScroll';
import { padNumber } from '@/lib/format';
import { prefersReducedMotion } from '@/lib/motion';
import { addColorSwitch, createPixels, getPixelSize } from '@/lib/pixels';
import { markActive, slideInvert } from '@/components/Home/shared/invert';
import { createTape } from './tape';

gsap.registerPlugin(ScrollTrigger);

const { clamp, interpolate, normalize } = gsap.utils;

// ─── Scroll and media ─────────────────────────────────────────────────────────────────────────
// Scroll each media takes to pass the line, in px. Also a media's smallest height, in px
const MEDIA_SCROLL = 120;
// A media grows when it is within this many screen heights of the line
const GROW_RANGE = 0.35;
// Ease of a media's growth as it nears the line
const easeGrowth = gsap.parseEase('power2.inOut');
// Where the active line stops, as a share of the stage's height from its top
const ACTIVE_LINE_STOP = 0.15;

// ─── Project switch (info rows) ───────────────────────────────────────────────────────────────
// The old info folds up: duration and stagger between rows, in seconds
const INFO_OUT_DURATION = 0.2;
const INFO_OUT_STAGGER = 0.03;
// The new info unfolds this long after the switch starts, in seconds
const INFO_IN_DELAY = 0.4;
// The new info unfolds: duration and stagger between rows, in seconds
const INFO_IN_DURATION = 0.6;
const INFO_IN_STAGGER = 0.05;

// ─── Column labels ────────────────────────────────────────────────────────────────────────────
// Labels coming in: duration and stagger, in seconds
const LABELS_IN_DURATION = 0.6;
const LABELS_IN_STAGGER = 0.1;
// Labels going out (scrolling back up): duration and stagger, in seconds
const LABELS_OUT_DURATION = 0.28;
const LABELS_OUT_STAGGER = 0.05;

// ─── Name drag ────────────────────────────────────────────────────────────────────────────────
// The pointer must move this far before a press on the names becomes a drag, in px
const DRAG_THRESHOLD = 4;

export function initDesktop(section, band) {
  const $ = (selector) => section.querySelector(selector);
  const $$ = (selector) => [...section.querySelectorAll(selector)];

  // ------ GENERAL ----------------------------------------------------
  const heading = $('[data-work-heading]');
  const stage = $('[data-work-stage]');
  const labels = [...$('[data-work-columns]').children];

  // ------ NAME -------------------------------------------------------
  const dragArea = $('[data-work-names-drag]');
  const nameList = $('[data-work-names]');
  const names = $$('[data-work-name]');
  const inverts = names.map((name) => name.querySelector('[data-work-name-invert]'));
  const hovers = names.map((name) => name.querySelector('[data-work-name-hover]'));

  // ------ INFOS ------------------------------------------------------
  const infoStack = $('[data-work-infos]');
  const infos = $$('[data-work-info]');
  const infoRows = infos.map((info) =>
    [...info.children].flatMap((child) => (child.tagName === 'DL' ? [...child.children] : [child]))
  );

  // ------ MEDIA ------------------------------------------------------
  const medias = $('[data-work-media]');
  const mediaGroups = $$('[data-work-media-group]');
  const mediaItems = $$('[data-work-media-item]');
  const mediaCount = $('[data-work-media-count]');

  // ------ PROJECTS (counted in media, never in px) -------------------
  const projectCount = names.length;
  const mediaTotal = mediaItems.length;
  const mediaPerProject = mediaGroups.map((group) => group.querySelectorAll('[data-work-media-item]').length);
  // firstMediaOf[project] = index of that project's first media
  const firstMediaOf = mediaPerProject.map((_, project) =>
    mediaPerProject.slice(0, project).reduce((total, count) => total + count, 0)
  );
  // projectOfMedia[i] = project that owns media i
  const projectOfMedia = mediaItems.map((item) => mediaGroups.findIndex((group) => group.contains(item)));

  // ------ PIXELS -----------------------------------------------------
  const pixels = createPixels(mediaItems);
  const pixelMixes = mediaGroups.map(() => ({ value: 1 }));

  // ------ TAPE (the media drawn as a roll of tape, see tape.js) ------
  // Its grey follows the pixels' mix: both turn with the same timing (addColorSwitch)
  const tape = createTape(medias, mediaItems, (i) => pixelMixes[projectOfMedia[i]].value);
  const drawTape = () => tape.draw(activeLineY, stage.clientHeight);

  let scrollProgress = 0; // 0 to 1 through the whole section
  let overscroll = 0; // media past the end of the section, in media (setupOverscroll)
  let activeIndex = -1; // -1 before the section, projectCount after the last media
  let infoIndex = -1; // the project whose info is currently shown
  let switchTimeline;
  let trigger;

  const setupProgress = () => {
    trigger = ScrollTrigger.create({
      trigger: section,
      start: 'top top',
      end: 'bottom bottom',
      onRefreshInit: setupLayout,
      onRefresh: (self) => {
        scrollProgress = self.progress;
        switchActiveProject(getActiveIndex(getPosition()), false);
        render();
      },
      onUpdate: (self) => {
        scrollProgress = self.progress;
        render();
        updateActiveIndex();
      }
    });
  };

  // ------ NAMELIST ---------------------------------------------------
  let namePositions = []; // how far down the list each name sits, plus one extra stop for the outro
  let nameListY = 0;

  const setupTranslateNameList = () => {
    const listTop = nameList.getBoundingClientRect().top;
    namePositions = names.map((name) => name.getBoundingClientRect().top - listTop);
    const lastName = names[projectCount - 1];
    namePositions.push(namePositions[projectCount - 1] + lastName.offsetHeight);
  };

  const updateTranslateNameList = (position) => {
    const project = getProjectAt(position);
    const first = firstMediaOf[project];
    // The last project ends when its last media leaves the line, which is the end of the scroll
    const next = firstMediaOf[project + 1] ?? mediaTotal;
    const projectProgress = clamp(0, 1, normalize(first, next, position));
    nameListY = activeLineY - interpolate(namePositions[project], namePositions[project + 1], projectProgress);
    gsap.set(nameList, { y: nameListY });
  };

  // ------ INFOS ------------------------------------------------------
  const updateTranslateInfos = () => {
    gsap.set(infoStack, { y: nameListY + (namePositions[infoIndex] ?? 0) });
  };

  // ------ MEDIAS -----------------------------------------------------
  const updateTranslateMedias = (position) => {
    const passedHeight = mediaHeights.reduce((sum, height, i) => {
      const passed = position - i;
      // The last media keeps sliding past the line on the overscroll, the others stop once fully passed
      return sum + height * (i === mediaTotal - 1 ? Math.max(0, passed) : clamp(0, 1, passed));
    }, 0);
    gsap.set(medias, { y: activeLineY - passedHeight });
  };

  // ------ POSITION ---------------------------------------------------
  let scrollLength = 0; // px of scroll the whole section is worth

  // One slot of scroll per media: the scroll ends as the last media leaves the line
  const setupPosition = () => {
    scrollLength = mediaTotal * MEDIA_SCROLL;
  };

  // Which media is on the line: 0 = first, 2.4 = third media, 40% through
  function getPosition() {
    return (scrollProgress * scrollLength) / MEDIA_SCROLL;
  }

  // The project that owns the media at this position
  function getProjectAt(position) {
    return Math.max(0, firstMediaOf.filter((first) => first <= position).length - 1);
  }

  // ------ MEDIA SCALE ------------------------------------------------
  let mediaRatios = []; // width / height of each media
  let mediaFullHeights = []; // height of each media when fully grown
  let mediaHeights = []; // height of each media this frame
  let growDistance = 0; // px of scroll within which a media grows

  const setupScaleMedias = () => {
    growDistance = window.innerHeight * GROW_RANGE;
    const columnWidth = medias.clientWidth;
    gsap.set(mediaItems, { width: columnWidth });
    mediaRatios = mediaItems.map((item) => item.offsetWidth / item.offsetHeight);
    mediaFullHeights = mediaRatios.map((ratio) => Math.min(columnWidth / ratio, columnWidth));
    // The pixel canvases follow the new sizes
    pixels.reset();
  };

  const updateScaleMedias = (position) => {
    mediaHeights = mediaFullHeights.map((fullHeight, i) => {
      const distance = Math.abs(position - i) * MEDIA_SCROLL;
      const closeness = clamp(0, 1, 1 - distance / growDistance);
      return interpolate(MEDIA_SCROLL, fullHeight, easeGrowth(closeness));
    });
    gsap.set(mediaItems, { width: (i) => mediaHeights[i] * mediaRatios[i] });
  };

  // ------ MEDIA PIXELS -----------------------------------------------
  const updatePixels = (position) => {
    mediaHeights.forEach((height, i) => {
      const distance = Math.max(0, i - position, position - i - 1) * MEDIA_SCROLL;
      const mix = pixelMixes[projectOfMedia[i]].value;
      pixels.draw(i, getPixelSize(distance, mix), height * mediaRatios[i]);
    });
  };

  // ------ ACTIVE LINE ------------------------------------------------
  let startActiveLine = 0;
  let endActiveLine = 0;
  let activeLineY = 0;

  const setupActiveLine = () => {
    // Starts where the first project's info just fits above the bottom of the stage
    startActiveLine = Math.max(0, stage.clientHeight - infos[0].offsetHeight);
    endActiveLine = Math.min(startActiveLine, stage.clientHeight * ACTIVE_LINE_STOP);
  };
  const updateActiveLine = () => {
    activeLineY = interpolate(startActiveLine, endActiveLine, scrollProgress);
  };

  // ------ ACTIVE INDEX -----------------------------------------------
  function getActiveIndex(position) {
    if (scrollProgress === 0) return -1;
    if (position >= mediaTotal) return projectCount;
    return getProjectAt(position);
  }

  const updateActiveIndex = () => {
    const index = getActiveIndex(getPosition());
    if (index !== activeIndex) switchActiveProject(index, true);
  };

  const switchActiveProject = (index, animate) => {
    activeIndex = index;
    const isAnimated = animate && !prefersReducedMotion();

    markActive(names, inverts, index);
    // The active name has no hover: its accent leaves if it was hovered when it became active
    if (hovers[index]) slideInvert(hovers[index], false);
    band.rollTo(index, isAnimated);
    section.querySelectorAll('video').forEach((video) => {
      if (mediaGroups[index]?.contains(video)) video.play().catch(() => {});
      else video.pause();
    });

    switchTimeline?.kill();
    switchTimeline = gsap.timeline();
    if (infoRows[infoIndex]) {
      switchTimeline.to(infoRows[infoIndex], {
        yPercent: -100,
        clipPath: 'inset(100% 0% 0% 0%)',
        duration: INFO_OUT_DURATION,
        stagger: { each: INFO_OUT_STAGGER, from: 'end' },
        ease: 'power2.in'
      });
    }
    switchTimeline
      .set(infos, { autoAlpha: 0 })
      .addLabel('switch')
      .call(() => {
        infoIndex = index;
        mediaCount.textContent = padNumber(mediaPerProject[index] ?? 0);
        render();
      });
    if (infos[index]) {
      switchTimeline.set(infos[index], { autoAlpha: 1 }, `switch+=${INFO_IN_DELAY}`).fromTo(
        infoRows[index],
        { yPercent: -100, clipPath: 'inset(100% 0% 0% 0%)' },
        {
          yPercent: 0,
          clipPath: 'inset(0% 0% 0% 0%)',
          duration: INFO_IN_DURATION,
          stagger: INFO_IN_STAGGER,
          ease: 'expo.out'
        },
        '<'
      );
    }
    addColorSwitch(switchTimeline, pixelMixes, index, isAnimated, (isColor) => ({
      value: isColor ? 0 : 1,
      onUpdate: render
    }));
    addColorSwitch(switchTimeline, mediaGroups, index, isAnimated, (isColor) => ({
      filter: `grayscale(${isColor ? 0 : 1})`
    }));

    if (!isAnimated) switchTimeline.progress(1);
  };

  // ------ INTRO ------------------------------------------------------
  const setupIntro = () => {
    gsap.fromTo(
      stage,
      { y: () => document.documentElement.clientHeight - stage.offsetTop - startActiveLine },
      {
        y: 0,
        ease: 'power2.out',
        scrollTrigger: { trigger: section, start: 'top 50%', end: 'top top', scrub: true, invalidateOnRefresh: true }
      }
    );
  };

  // ------ LABELS -----------------------------------------------------
  const setupLabels = () => {
    const hiddenLabel = { yPercent: 100, clipPath: 'inset(0% 0% 100% 0%)' };
    const shownLabel = { yPercent: 0, clipPath: 'inset(0% 0% 0% 0%)' };
    const isReduced = prefersReducedMotion();
    gsap.set(labels, hiddenLabel);

    ScrollTrigger.create({
      trigger: section,
      start: 'top 40%',
      end: 'max',
      // The heading goes from ghost to the foreground as the labels come in, and back as they leave
      onToggle: (self) => heading.toggleAttribute('data-started', self.isActive),
      onEnter: () =>
        gsap.to(labels, {
          ...shownLabel,
          duration: isReduced ? 0 : LABELS_IN_DURATION,
          stagger: isReduced ? 0 : LABELS_IN_STAGGER,
          ease: 'expo.out',
          overwrite: true
        }),
      onLeaveBack: () =>
        gsap.to(labels, {
          ...hiddenLabel,
          duration: isReduced ? 0 : LABELS_OUT_DURATION,
          stagger: { each: isReduced ? 0 : LABELS_OUT_STAGGER, from: 'end' },
          ease: 'power2.in',
          overwrite: true
        })
    });
  };

  // ------ NAME CLICK AND DRAG ----------------------------------------
  const listeners = new AbortController();
  const { signal } = listeners;
  let dragResetTimeout;

  const setupNameClicks = () => {
    names.forEach((name, project) => {
      const button = name.querySelector('button');
      button.addEventListener(
        'click',
        () => {
          // 1px of scroll past the project's first media, so that project is the active one
          const progress = (firstMediaOf[project] * MEDIA_SCROLL + 1) / scrollLength;
          scrollToY(trigger.start + progress * (trigger.end - trigger.start));
        },
        { signal }
      );

      // A name scrolled away from under the cursor loses its hover
      button.addEventListener(
        'pointerleave',
        (event) => {
          if (event.pointerType === 'mouse' && project === hoveredIndex) setHovered(-1);
        },
        { signal }
      );
    });

    // Hover starts on a real mouse move only, not when scrolling slides a name under a still
    // cursor (the browser then fires pointerenter, sometimes a pointermove at the same spot)
    let lastPointer = { x: NaN, y: NaN };
    dragArea.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType !== 'mouse') return;
        if (event.clientX === lastPointer.x && event.clientY === lastPointer.y) return;
        lastPointer = { x: event.clientX, y: event.clientY };
        setHovered(names.indexOf(event.target.closest('[data-work-name]')));
      },
      { signal }
    );
  };

  // The accent copy slides in on hover and out when the mouse leaves, like the invert. Not on
  // the active name: it's already there
  let hoveredIndex = -1;
  const setHovered = (project) => {
    if (project === hoveredIndex) return;
    if (hoveredIndex >= 0) {
      names[hoveredIndex].removeAttribute('data-hovered');
      slideInvert(hovers[hoveredIndex], false);
    }
    hoveredIndex = project;
    if (project < 0) return;
    names[project].setAttribute('data-hovered', '');
    if (!names[project].hasAttribute('data-active')) slideInvert(hovers[project], true);
  };

  const setupNameDrag = () => {
    let drag = null;

    dragArea.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button === 0) drag = { pointerY: event.clientY, scrollY: trigger.scroll(), hasMoved: false };
      },
      { signal }
    );

    dragArea.addEventListener(
      'pointermove',
      (event) => {
        if (!drag) return;
        const distance = drag.pointerY - event.clientY;
        if (!drag.hasMoved) {
          if (Math.abs(distance) < DRAG_THRESHOLD) return;
          drag.hasMoved = true;
          dragArea.setPointerCapture(event.pointerId);
        }
        const namesTravel = Math.max(
          1,
          namePositions[projectCount - 1] - namePositions[0] + startActiveLine - endActiveLine
        );
        const scrollPerPx = (trigger.end - trigger.start) / namesTravel;
        scrollToY(clamp(trigger.start, trigger.end, drag.scrollY + distance * scrollPerPx), { immediate: true });
      },
      { signal }
    );

    const endDrag = () => {
      dragResetTimeout = setTimeout(() => (drag = null));
    };
    dragArea.addEventListener('pointerup', endDrag, { signal });
    dragArea.addEventListener('pointercancel', endDrag, { signal });
    dragArea.addEventListener(
      'click',
      (event) => {
        if (!drag?.hasMoved) return;
        event.stopPropagation();
        event.preventDefault();
      },
      { capture: true, signal }
    );
  };

  // ------ OVERSCROLL -------------------------------------------------
  // Once the frame unpins, the media keep moving at the same pace until the section's end reaches
  // the middle of the screen. The names, the line and the active project stay as they ended
  const setupOverscroll = () => {
    ScrollTrigger.create({
      trigger: section,
      start: 'bottom bottom',
      end: 'bottom center',
      onUpdate: (self) => {
        const mediaPerPx = scrollLength / MEDIA_SCROLL / (trigger.end - trigger.start);
        overscroll = self.progress * (self.end - self.start) * mediaPerPx;
        render();
      }
    });
  };

  // ------ TAPE -------------------------------------------------------
  // Drawn every frame while the section is on screen: the videos play, the cursor heats the pixels
  const setupTape = () => {
    if (!tape) return;
    ScrollTrigger.create({
      trigger: section,
      start: 'top bottom',
      end: 'bottom top',
      onToggle: (self) => (self.isActive ? gsap.ticker.add(drawTape) : gsap.ticker.remove(drawTape))
    });
  };

  const setupLayout = () => {
    band.measure();
    setupActiveLine();
    setupTranslateNameList();
    setupScaleMedias();
    setupPosition();
    tape?.resize();
  };

  const setup = () => {
    setupLayout();
    setupProgress();
    setupIntro();
    setupLabels();
    setupNameClicks();
    setupNameDrag();
    setupOverscroll();
    setupTape();
  };

  const render = () => {
    const position = getPosition();
    updateActiveLine();
    updateTranslateNameList(position);
    updateTranslateInfos();
    const mediaPosition = position + overscroll;
    updateScaleMedias(mediaPosition);
    updateTranslateMedias(mediaPosition);
    updatePixels(mediaPosition);
  };
  setup();

  document.fonts?.ready.then(() => ScrollTrigger.refresh());

  // The triggers and tweens made here are reverted by gsap.matchMedia()
  return () => {
    switchTimeline?.kill();
    clearTimeout(dragResetTimeout);
    listeners.abort();
    gsap.ticker.remove(drawTape);
    tape?.destroy();
  };
}
