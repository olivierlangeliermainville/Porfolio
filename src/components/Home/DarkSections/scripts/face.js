import gsap from 'gsap';
import { prefersReducedMotion } from '@/lib/motion';
import { BLOCKS, MIN_HEAT, NOISE_FROM, NOISE_SIZE, NOISE_TO, TILE, noise } from '@/lib/pixelText';

/**
 * The grid's "dark face": on the black sections, the grid lines (UI/GridLines) are redrawn on a
 * canvas fixed over the screen, as dashed pixel lines that scroll with the page. The cursor and the
 * scroll heat the lines, which break into the pixel text's blocks (lib/pixelText) and cool back.
 * The real grid lines are masked from where the black starts, the canvas draws from there down.
 * Used by DarkSections (scripts/index.js); the edge (scripts/edge.js) reuses its exports, so the
 * lines in the rising black react to the cursor and the scroll the same way.
 */

const { clamp, interpolate, normalize } = gsap.utils;

// ─── Dashes ─────────────────────────────────────────────────────────────────────────────────────
// Length of a dash and of the gap after it, in px. Fixed to the page: they scroll with it
export const DASH_LENGTH = 2;
export const DASH_GAP = 2;

// ─── Heat (same idea as lib/pixelText) ──────────────────────────────────────────────────────────
// Heat lost per second
export const COOLING = 1.2;
// Longest frame counted for cooling, in s (a frame after a pause doesn't cool everything at once)
export const MAX_FRAME_TIME = 0.1;

// ─── Cursor ─────────────────────────────────────────────────────────────────────────────────────
// Radius of the cursor's brush, in px
const BRUSH_RADIUS = 110;
// Cursor movement between two move events that gives full heat, in px
const FAST_MOVE = 10;
// Heat given by a very slow cursor (0 to 1)
const SLOW_HEAT = 0.35;
// Distance between two heat samples along the cursor's path, in px
const BRUSH_STEP = 8;

// ─── Scroll ─────────────────────────────────────────────────────────────────────────────────────
// Scroll speed that gives full heat, in px per frame. Only lands inside the noise's blobs
export const FAST_SCROLL = 40;

/**
 * The x of every visible grid line, in px from the screen's left. A line is the left or right
 * border of a GridLines box. Also used by the edge, to draw the lines in the rising black.
 */
export const gridLineXs = () =>
  [...(document.querySelector('[data-grid-lines]')?.children ?? []), document.querySelector('[data-grid-center]')]
    .filter(Boolean)
    .flatMap((line) => {
      const box = line.getBoundingClientRect();
      const style = getComputedStyle(line);
      if (!box.width) return [];
      return [
        ...(parseFloat(style.borderLeftWidth) ? [Math.round(box.left)] : []),
        ...(parseFloat(style.borderRightWidth) ? [Math.round(box.right) - 1] : [])
      ];
    })
    .sort((a, b) => a - b);

// Block size for a heat from 0 to 1: the hotter, the bigger (lib/pixelText's BLOCKS)
export const blockSizeFor = (heat) => BLOCKS[Math.min(BLOCKS.length - 1, Math.floor(heat * BLOCKS.length))];

// How much of the scroll's heat lands on a point of the page, 0 to 1: only inside the noise's blobs
export const scrollBlobAt = (x, pageY) =>
  clamp(0, 1, normalize(NOISE_FROM, NOISE_TO, noise(x / NOISE_SIZE, pageY / NOISE_SIZE)));

/**
 * Heats the grid line tiles under the cursor's brush, all along its path from `from` to `to`
 * ({ x, y } in the same px as `lineXs` and the tile rows). `heatByLine[line][row]` keeps the
 * hottest value. Shared by the dark face and the edge, so both grids react the same way.
 */
export function brushLines(heatByLine, lineXs, from, to) {
  const tileRows = heatByLine[0]?.length ?? 0;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const strength = interpolate(SLOW_HEAT, 1, Math.min(1, distance / FAST_MOVE));
  const steps = Math.max(1, Math.ceil(distance / BRUSH_STEP));

  for (let step = 1; step <= steps; step++) {
    const x = interpolate(from.x, to.x, step / steps);
    const y = interpolate(from.y, to.y, step / steps);
    lineXs.forEach((lineX, line) => {
      if (Math.abs(lineX - x) >= BRUSH_RADIUS) return;
      const firstRow = Math.max(0, Math.floor((y - BRUSH_RADIUS) / TILE));
      const lastRow = Math.min(tileRows - 1, Math.floor((y + BRUSH_RADIUS) / TILE));
      for (let row = firstRow; row <= lastRow; row++) {
        const tileDistance = Math.hypot(lineX - x, (row + 0.5) * TILE - y);
        if (tileDistance < BRUSH_RADIUS) {
          const tileHeat = strength * (1 - (tileDistance / BRUSH_RADIUS) ** 2);
          heatByLine[line][row] = Math.max(heatByLine[line][row], tileHeat);
        }
      }
    });
  }
}

// Opacity of a block, for its size in px: a 1px line averaged over the block, kept visible
export const blockOpacity = (blockSize) => Math.min(1, 0.12 + 2 / blockSize);

/**
 * Fills one tile of a grid line with blocks: every other square of a column of `blockSize` squares
 * fixed to the page, so the line still reads as dashed. `pageOffset` is the page's scroll relative
 * to the canvas' top (px). `scale` multiplies every coordinate, for a canvas without a transform.
 */
export function drawLineBlocks(context, lineX, tileTop, blockSize, pageOffset, scale = 1) {
  const left = Math.floor(lineX / blockSize) * blockSize;
  const tileBottom = tileTop + TILE;
  const firstBlock = Math.floor((tileTop + pageOffset) / blockSize);
  for (let block = firstBlock; block * blockSize - pageOffset < tileBottom; block++) {
    if (block % 2) continue;
    const blockTop = Math.max(tileTop, block * blockSize - pageOffset);
    const blockBottom = Math.min(tileBottom, (block + 1) * blockSize - pageOffset);
    if (blockBottom > blockTop) {
      context.fillRect(left * scale, blockTop * scale, blockSize * scale, (blockBottom - blockTop) * scale);
    }
  }
}

/**
 * Starts the dark face. `canvas` is fixed over the screen, `fill` is the black layer: its top is
 * where the grid turns dark.
 */
export function createDarkFace(canvas, fill) {
  const context = canvas.getContext('2d');
  const gridRoot = document.querySelector('[data-grid-lines]');
  const gridCenter = document.querySelector('[data-grid-center]');
  const maskedElements = [gridRoot?.parentElement, gridCenter].filter(Boolean);
  if (!context || !gridRoot || !maskedElements.length) return;

  const isStill = prefersReducedMotion();
  const hasCursor = !isStill && matchMedia('(hover: hover) and (pointer: fine)').matches;

  let lineXs = [];
  let tileRows = 0;
  let screenWidth = 0;
  let screenHeight = 0;
  let lineColor = '';
  let blockColor = '';
  // Heat of each tile, per line: heatByLine[line][row]
  let heatByLine = [];
  let lastMaskTop = null;
  let lastScrollY = window.scrollY;
  let lastTime = 0;
  let lastPointer = null;

  // Canvas at the screen's size, grid line positions and colors
  const resize = () => {
    const pixelRatio = Math.min(window.devicePixelRatio, 2);
    screenWidth = window.innerWidth;
    screenHeight = window.innerHeight;
    canvas.width = Math.round(screenWidth * pixelRatio);
    canvas.height = Math.round(screenHeight * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    lineXs = gridLineXs();
    tileRows = Math.ceil(screenHeight / TILE);
    heatByLine = lineXs.map(() => new Float32Array(tileRows));
    const style = getComputedStyle(fill);
    lineColor = style.getPropertyValue('--color-light').trim();
    blockColor = style.getPropertyValue('--color-mid').trim();
    lastMaskTop = null;
  };

  // Heats the line tiles near the cursor, all along its path since the last move
  const onPointerMove = (event) => {
    const pointer = { x: event.clientX, y: event.clientY };
    brushLines(heatByLine, lineXs, lastPointer ?? pointer, pointer);
    lastPointer = pointer;
  };

  const draw = () => {
    const time = gsap.ticker.time;
    const blackTop = Math.round(fill.getBoundingClientRect().top);
    const visibleTop = Math.max(0, blackTop);

    // Mask the real grid lines below the black's top (no mask once the black is below the screen)
    if (visibleTop !== lastMaskTop) {
      lastMaskTop = visibleTop;
      const mask =
        visibleTop >= screenHeight ? '' : `linear-gradient(to bottom, #000 ${visibleTop}px, transparent ${visibleTop}px)`;
      maskedElements.forEach((element) => {
        element.style.maskImage = mask;
        element.style.webkitMaskImage = mask;
      });
    }

    context.clearRect(0, 0, screenWidth, screenHeight);
    const elapsed = lastTime ? Math.min(time - lastTime, MAX_FRAME_TIME) : 0;
    lastTime = time;
    const scrollY = window.scrollY;
    const scrollHeat = isStill ? 0 : Math.min(1, Math.abs(scrollY - lastScrollY) / FAST_SCROLL);
    lastScrollY = scrollY;
    if (blackTop >= screenHeight) return;

    // The dashed lines at rest, only below the black's top
    context.save();
    context.beginPath();
    context.rect(0, visibleTop, screenWidth, screenHeight);
    context.clip();
    context.strokeStyle = lineColor;
    context.lineWidth = 1;
    context.setLineDash([DASH_LENGTH, DASH_GAP]);
    context.lineDashOffset = scrollY % (DASH_LENGTH + DASH_GAP);
    context.beginPath();
    lineXs.forEach((x) => {
      context.moveTo(x + 0.5, visibleTop);
      context.lineTo(x + 0.5, screenHeight);
    });
    context.stroke();

    // Heated tiles: clear the dashes there and draw blocks sized by the heat
    context.fillStyle = blockColor;
    lineXs.forEach((x, line) => {
      const lineHeat = heatByLine[line];
      for (let row = Math.floor(visibleTop / TILE); row < tileRows; row++) {
        const tileTop = row * TILE;
        const cooled = lineHeat[row] - COOLING * elapsed;
        lineHeat[row] = cooled > MIN_HEAT ? cooled : 0;
        const tileHeat = Math.max(lineHeat[row], scrollHeat * scrollBlobAt(x, tileTop + scrollY));
        if (tileHeat < MIN_HEAT) continue;

        const blockSize = blockSizeFor(tileHeat);
        // Clear the 3px around the line
        context.clearRect(x - 1, tileTop, 3, TILE);
        context.globalAlpha = blockOpacity(blockSize);
        drawLineBlocks(context, x, tileTop, blockSize, scrollY);
        context.globalAlpha = 1;
      }
    });
    context.restore();
  };

  resize();
  window.addEventListener('resize', () => {
    resize();
    draw();
  });

  // Redraw every frame while the black is on screen (the heat fades), once more when it leaves.
  // With reduced motion: only on scroll
  new IntersectionObserver(([entry]) => {
    gsap.ticker.remove(draw);
    if (entry.isIntersecting && !isStill) gsap.ticker.add(draw);
    if (hasCursor) {
      if (entry.isIntersecting) window.addEventListener('pointermove', onPointerMove, { passive: true });
      else window.removeEventListener('pointermove', onPointerMove);
    }
    lastPointer = null;
    lastScrollY = window.scrollY;
    draw();
  }).observe(fill);
  if (isStill) window.addEventListener('scroll', draw, { passive: true });
}
