/**
 * The Capabilities section rolls on a cylinder lying across the screen, with the grid lines and
 * the page's sheet of paper (Layout's [data-sheet]) clipped to its shape. Used by scripts/index.js.
 * This file computes the cylinder every frame; it also turns each [data-roll] element in CSS,
 * unless canvas.js draws the section bent in WebGL instead (`rollsItems: false`).
 * Depends on GSAP (ScrollTrigger for the bend) and UI/GridLines (hidden and redrawn bent in an SVG).
 *
 * How the roll works: the cylinder's axis is the middle of the section's screen (the middle of the
 * screen while the section is pinned, scrolling with it before and after). A point turns away the
 * farther it is from that middle: pushed back, smaller in perspective and squashed vertically.
 * Each half has its own bend: the upper half starts flat (in line with the page above) and bends
 * in as the section arrives; the lower half starts bent and flattens as the section leaves.
 */
import gsap from 'gsap';

const { clamp, mapRange } = gsap.utils;

// ─── Cylinder ─────────────────────────────────────────────────────────────────────────────────
// Radius when fully bent, in screen heights. Smaller = tighter roll
const CYLINDER_RADIUS = 1.2;
// Camera field of view, in degrees. Higher = things shrink more as they turn away
const CAMERA_FOV = 60;
// Smallest bend used for the radius (radius / bend), so a flat half gets a huge radius, not infinity
const MIN_BEND = 1e-4;
// Angle step when searching for a half's visible edge, in radians
const EDGE_SEARCH_STEP = 0.005;
// Cap on how far a nearly flat half extends, in screen heights (flat, it would never end)
const MAX_HALF_SCREENS = 3;

// ─── Bend ─────────────────────────────────────────────────────────────────────────────────────
// Scroll range of each bend, as the section's edge position on screen in % of the screen height.
// Upper half bends in while the section's top goes from 0% to -60%
const TOP_BEND = { start: 0, end: -60 };
// Lower half flattens while the section's bottom goes from 160% to 100%
const BOTTOM_BEND = { start: 160, end: 100 };
const BEND_EASE = 'power1.inOut';
// Scrub lag behind the scroll, in s
const BEND_SCRUB = 0.3;

// ─── Range ────────────────────────────────────────────────────────────────────────────────────
// ScrollTrigger range in which the cylinder can be on screen (index.js draws every frame within it)
export const ROLL_RANGE = { start: 'top 110%', end: 'bottom -10%' };

// ─── Drawing ──────────────────────────────────────────────────────────────────────────────────
// Distance between points of a bent grid line, in px of the flat page
const CURVE_STEP = 12;
// CSS roll: an element more than this many screens above or below the screen is left as is
const SKIP_MARGIN_SCREENS = 1;
// CSS roll fade, by tilt (1 = facing the screen, 0 = edge on): fully visible above START, gone at
// END. Edge-on elements are squashed to a few px and would flicker
const TILT_FADE_START = 0.5;
const TILT_FADE_END = 0.2;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/**
 * @param section the Capabilities section; its [data-roll] elements turn in CSS unless `rollsItems` is false
 * @returns `{ measure, draw }`: call measure() after a resize or layout change, draw() every frame
 * within ROLL_RANGE. draw() returns the cylinder, or null once it's off screen:
 * `{ radius: { top, bottom } (px), edge: { top, bottom } (angle in radians at which each half is
 * seen edge on), bend: { top, bottom } (0 flat to 1 bent), distance (camera to screen, px) }`
 */
export function createCapabilitiesRoll(section, { rollsItems = true } = {}) {
  const rolledElements = rollsItems ? [...section.querySelectorAll('[data-roll]')] : [];
  const setters = rolledElements.map((element) => gsap.quickSetter(element, 'css'));
  const pageGridLines = [...document.querySelectorAll('[data-grid-lines], [data-grid-center]')];
  const sheet = document.querySelector('[data-sheet]');

  // Measured flat by measure()
  let rolledItems = []; // { setter, x, y }: each element's center, y in page px
  let gridLineXs = []; // x of every grid line border, in px
  let sheetLeft = 0;
  let sheetRight = 0;

  // Bent grid lines, behind the page like the straight ones
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  Object.assign(svg.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    zIndex: '-10',
    pointerEvents: 'none',
    visibility: 'hidden',
    overflow: 'visible',
    // Like UI/GridLines: invisible over black
    mixBlendMode: 'multiply'
  });
  const path = document.createElementNS(SVG_NAMESPACE, 'path');
  Object.assign(path.style, { fill: 'none', stroke: 'var(--color-line)', strokeWidth: '1' });
  svg.append(path);
  document.body.append(svg);

  // 0 = flat, 1 = bent. Scrubbed by the scroll
  const bend = { top: 0, bottom: 1 };
  gsap.fromTo(
    bend,
    { top: 0 },
    {
      top: 1,
      ease: BEND_EASE,
      scrollTrigger: {
        trigger: section,
        start: `top ${TOP_BEND.start}%`,
        end: `top ${TOP_BEND.end}%`,
        scrub: BEND_SCRUB
      }
    }
  );
  gsap.fromTo(
    bend,
    { bottom: 1 },
    {
      bottom: 0,
      ease: BEND_EASE,
      scrollTrigger: {
        trigger: section,
        start: `bottom ${BOTTOM_BEND.start}%`,
        end: `bottom ${BOTTOM_BEND.end}%`,
        scrub: BEND_SCRUB
      }
    }
  );

  /** Measures the elements, grid lines and sheet where they are when flat */
  const measure = () => {
    gsap.set(rolledElements, { clearProps: 'transform,opacity' });
    if (sheet) {
      sheet.style.clipPath = '';
      const box = sheet.getBoundingClientRect();
      sheetLeft = box.left;
      sheetRight = box.right;
    }
    rolledItems = rolledElements.map((element, index) => {
      const box = element.getBoundingClientRect();
      return { setter: setters[index], x: box.left + box.width / 2, y: box.top + box.height / 2 + window.scrollY };
    });
    // The middle of each visible border of each grid line
    gridLineXs = [...document.querySelectorAll('[data-grid-lines] > *, [data-grid-center]')].flatMap((line) => {
      const box = line.getBoundingClientRect();
      const style = getComputedStyle(line);
      if (style.display === 'none') return [];
      const leftBorder = parseFloat(style.borderLeftWidth);
      const rightBorder = parseFloat(style.borderRightWidth);
      return [
        ...(leftBorder ? [box.left + leftBorder / 2] : []),
        ...(rightBorder ? [box.right - rightBorder / 2] : [])
      ];
    });
  };

  const draw = () => {
    const screenWidth = document.documentElement.clientWidth;
    const screenHeight = document.documentElement.clientHeight;
    const cameraDistance = screenHeight / 2 / Math.tan((CAMERA_FOV * Math.PI) / 360);
    // The cylinder's axis: the middle of the screen while the section is pinned, scrolling with
    // the section before and after
    const sectionBox = section.getBoundingClientRect();
    const center = {
      x: screenWidth / 2,
      y: Math.min(Math.max(sectionBox.top, 0), sectionBox.bottom - screenHeight) + screenHeight / 2
    };

    // Per half: its radius (grows toward infinity as it flattens), and its edge, the angle at
    // which it reaches farthest from the center on screen (past it, points go around the back).
    // `onScreen`: that farthest distance on screen; `flat`: the length of page it covers. Both
    // capped at MAX_HALF_SCREENS
    const halves = Object.fromEntries(
      Object.entries(bend).map(([half, amount]) => {
        const radius = (CYLINDER_RADIUS * screenHeight) / Math.max(amount, MIN_BEND);
        const screenOffsetAt = (angle) =>
          (radius * Math.sin(angle) * cameraDistance) / (cameraDistance + radius * (1 - Math.cos(angle)));
        let edge = 0;
        for (let angle = EDGE_SEARCH_STEP; angle <= Math.PI / 2; angle += EDGE_SEARCH_STEP) {
          if (screenOffsetAt(angle) > screenOffsetAt(edge)) edge = angle;
        }
        const maxLength = MAX_HALF_SCREENS * screenHeight;
        return [
          half,
          {
            radius,
            edge,
            onScreen: Math.min(screenOffsetAt(edge), maxLength),
            flat: Math.min(radius * edge, maxLength)
          }
        ];
      })
    );

    // A point of the flat page (screen px) as seen on the cylinder: its position, scale and tilt
    // (cos of its angle: 1 facing the screen, 0 edge on). Stops at the half's edge
    const projectOnCylinder = (x, y) => {
      const { radius, edge } = y < center.y ? halves.top : halves.bottom;
      const angle = clamp(-edge, edge, (y - center.y) / radius);
      const scale = cameraDistance / (cameraDistance + radius * (1 - Math.cos(angle)));
      return {
        x: center.x + (x - center.x) * scale,
        y: center.y + radius * Math.sin(angle) * scale,
        scale,
        tilt: Math.cos(angle)
      };
    };

    // Each grid line along the cylinder, from edge to edge, one point every CURVE_STEP px of page
    const flatTop = center.y - halves.top.flat;
    const flatHeight = halves.top.flat + halves.bottom.flat;
    const curveSteps = Math.ceil(flatHeight / CURVE_STEP);
    const gridLineCurves = gridLineXs.map((x) =>
      Array.from({ length: curveSteps + 1 }, (_, step) =>
        projectOnCylinder(x, flatTop + (step / curveSteps) * flatHeight)
      )
    );
    // The cylinder's top and bottom on screen, or the section's own if it ends first (a flat half
    // reaches past the section)
    const cylinderTop = Math.max(center.y - halves.top.onScreen, projectOnCylinder(center.x, sectionBox.top).y);
    const cylinderBottom = Math.min(
      center.y + halves.bottom.onScreen,
      projectOnCylinder(center.x, sectionBox.bottom).y
    );

    // Off screen: show the page's own grid lines and lay the elements flat
    const isOnScreen = cylinderTop < screenHeight && cylinderBottom > 0;
    svg.style.visibility = isOnScreen ? 'visible' : 'hidden';
    pageGridLines.forEach((line) => (line.style.opacity = isOnScreen ? '0' : ''));

    // Clip the sheet: down its left edge on the cylinder, back up its right edge, in the sheet's
    // own px. It stops at the section's bottom, where the black (Home/DarkSections) takes over
    if (sheet) {
      const sheetEdgeOnCylinder = (x) =>
        Array.from({ length: curveSteps + 1 }, (_, step) =>
          projectOnCylinder(x, Math.min(sectionBox.bottom, flatTop + (step / curveSteps) * flatHeight))
        );
      const outline = [...sheetEdgeOnCylinder(sheetLeft), ...sheetEdgeOnCylinder(sheetRight).reverse()];
      sheet.style.clipPath = isOnScreen
        ? `polygon(${outline.map((point) => `${(point.x - sheetLeft).toFixed(1)}px ${point.y.toFixed(1)}px`).join(',')})`
        : '';
    }
    if (!isOnScreen) {
      gsap.set(rolledElements, { clearProps: 'transform,opacity' });
      return null;
    }

    // CSS roll: move, scale and squash each element to where its center lands on the cylinder
    rolledItems.forEach((item) => {
      const y = item.y - window.scrollY;
      const skipMargin = screenHeight * SKIP_MARGIN_SCREENS;
      if (y < -skipMargin || y > screenHeight + skipMargin) return;
      const point = projectOnCylinder(item.x, y);
      item.setter({
        x: point.x - item.x,
        y: point.y - y,
        scaleX: point.scale,
        scaleY: point.scale * point.tilt,
        opacity: clamp(0, 1, mapRange(TILT_FADE_END, TILT_FADE_START, 0, 1, point.tilt))
      });
    });

    // Grid lines: bent on the cylinder, straight on the page above and below it (the cylinder is
    // in front, so they stop at its edges)
    path.setAttribute(
      'd',
      gridLineCurves
        .map((curve, index) => {
          const x = gridLineXs[index].toFixed(1);
          const onCylinder = curve.map(
            (point, step) => `${step ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`
          );
          const above = cylinderTop > 0 ? `M${x} 0L${x} ${cylinderTop.toFixed(1)}` : '';
          const below = cylinderBottom < screenHeight ? `M${x} ${cylinderBottom.toFixed(1)}L${x} ${screenHeight}` : '';
          return above + onCylinder.join('') + below;
        })
        .join('')
    );

    return {
      radius: { top: halves.top.radius, bottom: halves.bottom.radius },
      edge: { top: halves.top.edge, bottom: halves.bottom.edge },
      bend: { ...bend },
      distance: cameraDistance
    };
  };

  measure();
  return { measure, draw };
}
