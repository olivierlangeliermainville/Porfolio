/**
 * What I do (Capabilities.astro) rolls on a cylinder lying across the screen, and the grid lines
 * with it. The farther up or down from the middle of
 * the screen, the more a thing turns away: pushed back, smaller in perspective toward the middle of
 * the screen (the grid lines curve in), and shorter as it tilts.
 *
 * The cylinder scrolls into view from the bottom of the screen with the section, stays in the
 * middle while the section rolls around it (the camera turning around it), and scrolls out the
 * top. Its middle is the middle of the section's screen (the canvas held on it,
 * capabilitiesCanvas.js). Each half bends on its own: the lower half always bent until the section
 * is held, the upper half flat (in line with the page above) until then and bending in as it's
 * held. At the end, the lower half straightens as the section lets go, in line with the page
 * below. The grid lines over it are drawn on it, the page's ones stop at its edges, behind it.
 *
 * In CSS: each `[data-roll]` turns as a whole, around its own center (keep them short: a row, a
 * box). Where the browser draws HTML in a canvas, capabilitiesCanvas.js bends the section itself
 * instead, smoothly (`rollsItems` false here). The grid lines (UI/GridLines) are hidden meanwhile,
 * and drawn bent in an svg over the screen.
 */
import gsap from 'gsap';

// ─── Cylinder ─────────────────────────────────────────────────────────────────────────────────
// Its radius, a share of the screen's height. Smaller = a tighter roll. Past a quarter turn
// (radius × 1.57 from the middle) things stop turning
const RADIUS = 1.2;
// Field of view of the camera, in degrees: the higher, the smaller things get as they turn away
const FOV = 60;

// ─── Bend ─────────────────────────────────────────────────────────────────────────────────────
// Where the section's top is on screen as the upper half bends in, and its end as the lower half
// straightens, in % of the screen's height from the top. The section is held from its top at 0%
// to its end at 100%: the upper half bends right after, the lower half straightens right before
const TOP_IN = [0, -40];
const BOTTOM_OUT = [140, 100];
// How it bends over that scroll (a GSAP ease), and how long it trails behind the scroll, in s
// (ScrollTrigger's scrub: true = no lag)
const BEND_EASE = 'power1.inOut';
const BEND_SCRUB = 0.3;

// ─── Range ────────────────────────────────────────────────────────────────────────────────────
// While the cylinder can be on screen, a little past the section's edges (Capabilities.astro
// draws every frame meanwhile): its edges reach a hair past the section's screen
export const ROLL_RANGE = { start: 'top 110%', end: 'bottom -10%' };

// The CSS roll: a thing fades as it turns edge on, squashed to a few px it flickers. Its tilt (1
// facing the screen, 0 edge on) at which it's gone, and from which it starts to fade
const TILT_FADE_END = 0.2;
const TILT_FADE_START = 0.5;

/**
 * @param section the section, its `[data-roll]` turn unless `rollsItems` is false
 * @returns `{ measure, draw }`: measure() after a resize or a layout change, draw() every frame
 * while the section is near the screen (ROLL_RANGE). draw() returns the cylinder: `distance` in px
 * and for each half `{ top, bottom }`: its `radius` in px, its `edge`, the turn (in radians) at
 * which it's seen edge on, and its `bend`, 0 flat to 1. null while it's off screen
 */
export function createCapabilitiesRoll(section, { rollsItems = true } = {}) {
  const elements = rollsItems ? [...section.querySelectorAll('[data-roll]')] : [];
  // A setter each, for the transform every frame
  const setters = elements.map((element) => gsap.quickSetter(element, 'css'));
  // The things, their center in the page and the grid lines' x, measured flat by measure()
  let items = [];
  let lineXs = [];
  const gridLines = [...document.querySelectorAll('[data-grid-lines], [data-grid-center]')];

  // The bent grid lines, behind the page like the straight ones
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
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
    // Like the page's (UI/GridLines): faint over the dark sections after it
    mixBlendMode: 'difference'
  });
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  Object.assign(path.style, { fill: 'none', stroke: 'var(--color-line)', strokeWidth: '1' });
  svg.append(path);
  document.body.append(svg);

  // Each half, 0 flat, 1 bent: the upper half in at the start of the hold, the lower half out at
  // its end
  const bend = { top: 0, bottom: 1 };
  gsap.fromTo(
    bend,
    { top: 0 },
    {
      top: 1,
      ease: BEND_EASE,
      scrollTrigger: { trigger: section, start: `top ${TOP_IN[0]}%`, end: `top ${TOP_IN[1]}%`, scrub: BEND_SCRUB }
    }
  );
  gsap.fromTo(
    bend,
    { bottom: 1 },
    {
      bottom: 0,
      ease: BEND_EASE,
      scrollTrigger: { trigger: section, start: `bottom ${BOTTOM_OUT[0]}%`, end: `bottom ${BOTTOM_OUT[1]}%`, scrub: BEND_SCRUB }
    }
  );

  /** The things and the grid lines where they'd be flat */
  const measure = () => {
    gsap.set(elements, { clearProps: 'transform,opacity' });
    items = elements.map((element, index) => {
      const box = element.getBoundingClientRect();
      return { setter: setters[index], x: box.left + box.width / 2, y: box.top + box.height / 2 + window.scrollY };
    });
    // Each border of the lines, at its middle
    lineXs = [...document.querySelectorAll('[data-grid-lines] > *, [data-grid-center]')].flatMap((line) => {
      const box = line.getBoundingClientRect();
      const style = getComputedStyle(line);
      if (style.display === 'none') return [];
      const left = parseFloat(style.borderLeftWidth);
      const right = parseFloat(style.borderRightWidth);
      return [...(left ? [box.left + left / 2] : []), ...(right ? [box.right - right / 2] : [])];
    });
  };

  const draw = () => {
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    const distance = height / 2 / Math.tan((FOV * Math.PI) / 360);
    // The middle of the section's screen: in the middle of the screen while it's held there,
    // scrolling with the section before and after
    const box = section.getBoundingClientRect();
    const center = { x: width / 2, y: Math.min(Math.max(box.top, 0), box.bottom - height) + height / 2 };
    // Each half: flatter the less bent, its radius growing to infinity (almost: 1e-4 bent). Its
    // edge, seen from the camera: the turn at which it's farthest from the middle on screen, past
    // it things go around the back. How far that is on screen, and on the flat screen (at most 3
    // screens: flat, it never ends)
    const halves = Object.fromEntries(
      Object.entries(bend).map(([half, amount]) => {
        const radius = (RADIUS * height) / Math.max(amount, 1e-4);
        const heightAt = (angle) => (radius * Math.sin(angle) * distance) / (distance + radius * (1 - Math.cos(angle)));
        let edge = 0;
        for (let angle = 0.005; angle <= Math.PI / 2; angle += 0.005) if (heightAt(angle) > heightAt(edge)) edge = angle;
        return [half, { radius, edge, onScreen: Math.min(heightAt(edge), 3 * height), flat: Math.min(radius * edge, 3 * height) }];
      })
    );
    // A point of the flat screen on the cylinder: where it shows, its scale and its tilt. Up to
    // its edge
    const roll = (x, y) => {
      const { radius, edge } = y < center.y ? halves.top : halves.bottom;
      const angle = gsap.utils.clamp(-edge, edge, (y - center.y) / radius);
      const scale = distance / (distance + radius * (1 - Math.cos(angle)));
      return {
        x: center.x + (x - center.x) * scale,
        y: center.y + radius * Math.sin(angle) * scale,
        scale,
        tilt: Math.cos(angle)
      };
    };

    // Each line down the cylinder seen, from edge to edge: pulled toward the middle. A point every
    // 12px of the flat screen. Its edges on screen
    const flatTop = center.y - halves.top.flat;
    const flatHeight = halves.top.flat + halves.bottom.flat;
    const steps = Math.ceil(flatHeight / 12);
    const curves = lineXs.map((x) =>
      Array.from({ length: steps + 1 }, (_, step) => roll(x, flatTop + (step / steps) * flatHeight))
    );
    const top = center.y - halves.top.onScreen;
    const bottom = center.y + halves.bottom.onScreen;

    // Off screen: the page's own grid lines, and the things flat
    const isOnScreen = top < height && bottom > 0;
    svg.style.visibility = isOnScreen ? 'visible' : 'hidden';
    gridLines.forEach((line) => (line.style.opacity = isOnScreen ? '0' : ''));
    if (!isOnScreen) {
      gsap.set(elements, { clearProps: 'transform,opacity' });
      return null;
    }

    items.forEach((item) => {
      const y = item.y - window.scrollY;
      // Off screen by more than a screen: left flat
      if (y < -height || y > height * 2) return;
      const point = roll(item.x, y);
      item.setter({
        x: point.x - item.x,
        y: point.y - y,
        scaleX: point.scale,
        scaleY: point.scale * point.tilt,
        opacity: gsap.utils.clamp(0, 1, (point.tilt - TILT_FADE_END) / (TILT_FADE_START - TILT_FADE_END))
      });
    });

    // The lines on the cylinder, and the page's straight above and below it: they stop at its
    // edges, it's in front of them
    path.setAttribute(
      'd',
      curves
        .map((curve, index) => {
          const x = lineXs[index].toFixed(1);
          const onCylinder = curve.map((point, step) => `${step ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`);
          const above = top > 0 ? `M${x} 0L${x} ${top.toFixed(1)}` : '';
          const below = bottom < height ? `M${x} ${bottom.toFixed(1)}L${x} ${height}` : '';
          return above + onCylinder.join('') + below;
        })
        .join('')
    );
    return {
      radius: { top: halves.top.radius, bottom: halves.bottom.radius },
      edge: { top: halves.top.edge, bottom: halves.bottom.edge },
      bend: { ...bend },
      distance
    };
  };

  measure();
  return { measure, draw };
}
