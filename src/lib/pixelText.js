/**
 * A large text that comes in as pixels and resolves to sharp, then breaks into pixels again under
 * the cursor, like the media (lib/pixels.js). Used on the hero's name (Home/Hero), the Work band,
 * the Contact title, and through createPixelTitle() on a page's large title (a trial's, the 404's).
 * Its values (TILE, BLOCKS, noise...) are shared by lib/mediaPlane's BREAK_GLSL and DarkSections.
 * Depends on gsap (SplitText) and lib/pageTransition.
 *
 * A canvas in the container draws the text in tiles, shown only while a tile is warm: the rest of
 * the time the text itself shows. The hotter a tile, the bigger its blocks. Left alone, a cloud of
 * noise drifts across it now and then. The cursor effect needs a mouse; nothing runs when the
 * visitor prefers less motion.
 *
 * With a `fill`, the letters (and their blocks) are cut out of a media multiplied by the text's
 * color: its whites take the color, its darks stay. The canvas then shows and redraws every frame
 * while it's on screen, for videos and media swaps.
 */
import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { hasMouse, prefersReducedMotion } from '@/lib/motion';
import { onPageRevealed } from '@/lib/pageTransition';

gsap.registerPlugin(SplitText);

// HOW IT WORKS
// The container is cut into square tiles. Each tile has a "heat" value:
//   0           sharp text (the canvas is hidden when every tile is at 0)
//   0 → 1       pixelated, with bigger blocks the hotter it is (see BLOCKS)
//   ≥ HIDDEN    not drawn at all (only used by the reveal and the dissolve)
// Heat is added by the cursor, the reveal and the idle wave, and drops back to 0 on its own.
//
// Cheat sheet with the current values:
//   heat  0.04–0.25   0.25–0.5   0.5–0.75   0.75+    ≥ 1.25
//   look  5px blocks  10px       20px       30px     hidden
// The blocks keep the text's color, but look lighter the bigger they are: each block averages
// the letter with the empty space around it

// ─── Grid ─────────────────────────────────────────────────────────────────────────────────────
// Size of a tile, in px. Smaller = finer patches, but more work per frame
export const TILE = 16;
// Block sizes in px, from coolest to hottest. The 0–1 heat range is split evenly between them:
// with 4 sizes, each covers 0.25 of heat. The blocks form one grid over the whole text; sizes that
// divide TILE (2, 4, 8, 16) line up with the tiles, others (like 5, 10, 20, 30) get cut at the tile
// edges, which gives a messier look
export const BLOCKS = [5, 10, 20, 30];

// ─── Cooling ──────────────────────────────────────────────────────────────────────────────────
// Heat lost per second. At 1, a tile at full heat takes 1s to turn sharp. Lower = longer trail
const COOLING = 0.5;
// Below this heat, a tile snaps to sharp instead of lingering in the smallest blocks
export const MIN_HEAT = 0.04;
// Longest time step of one frame, in seconds: after a stalled frame the tiles don't jump ahead
const MAX_FRAME_TIME = 0.1;

// ─── Cursor ───────────────────────────────────────────────────────────────────────────────────
// Radius of the brush, in px. Tiles at the center get the full heat, fading out to the edge
const RADIUS = 70;
// Mouse movement (px between two move events) that gives full heat (1 = biggest blocks).
// Lower = easier to reach full heat
const FAST = 10;
// Heat given by a very slow cursor (0.3 = second block size). Raise it for a stronger effect
// even when barely moving
const SLOW_HEAT = 0.3;
// Distance between two brush stamps along the cursor's path, in px: half a tile, so no gaps
const BRUSH_STEP = TILE / 2;

// ─── Reveal (on load) ─────────────────────────────────────────────────────────────────────────
// Every tile starts with at least this heat, so it's invisible. It appears (in the biggest
// blocks) once it cools below it, then keeps sharpening. Must be above 1
export const HIDDEN = 1.25;
// Extra starting heat, random per tile: makes tiles pop in scattered. Divide by COOLING to get
// seconds (0.6 / 0.5 = up to 1.2s later)
const REVEAL_RANDOM = 0.6;
// Extra starting heat for the tiles farthest from the screen center: makes the reveal spread
// from the center outward. 0 = no cascade
const REVEAL_CASCADE = 0.4;

// ─── Dissolve (on scroll, see dissolve()) ─────────────────────────────────────────────────────
// The tiles break up one after the other, top rows first: from sharp through each block size to
// hidden. How long one takes, as a share of the whole dissolve: the rest spreads them out
const DISSOLVE_RAMP = 0.35;
// How much their order follows their row (top first) rather than chance. 0 = scattered
const DISSOLVE_CASCADE = 0.5;

// ─── Idle wave ────────────────────────────────────────────────────────────────────────────────
// A soft band sweeps left to right across the text. Inside it, only blob-shaped patches
// (from animated noise) heat up, so it looks like a cloud of pixels drifting through.
// Seconds without cursor movement before a wave starts (repeats as long as it stays idle)
const IDLE_DELAY = 3;
// Speed of the band in px per second, and its half-width in px (soft at both edges)
const SCAN_SPEED = 200;
const SCAN_WIDTH = 620;
// Max heat the wave gives. 0.7 = third block size. Lower = subtler wave
const SCAN_HEAT = 0.7;
// Size of the blobs in px, and how fast they change shape as the band moves
export const NOISE_SIZE = 140;
const NOISE_SPEED = 0.8;
// Turn the noise (0–1) into blobs: below NOISE_FROM no heat, above NOISE_TO full heat, a gradient
// in between. Raise NOISE_FROM = fewer, smaller blobs. Closer together = harder blob edges
export const NOISE_FROM = 0.35;
export const NOISE_TO = 0.65;

const createCanvas = (width, height) =>
  Object.assign(document.createElement('canvas'), {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height))
  });

// 0 under `from`, 1 over `to`, linear between
const progressBetween = (value, from, to) => gsap.utils.clamp(0, 1, (value - from) / (to - from));

// An S-curve from 0 to 1 (smoothstep): eases in and out of `progress`, also 0 to 1
const smoothstep = (progress) => progress ** 2 * (3 - 2 * progress);

// A random value from 0 to 1 for each point of a grid, always the same for the same point
const hash = (x, y) => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

// Value noise, from 0 to 1: the grid's random values, eased between the 4 around the point
export const noise = (x, y) => {
  const column = Math.floor(x);
  const row = Math.floor(y);
  const easedX = smoothstep(x - column);
  const easedY = smoothstep(y - row);
  const topLeft = hash(column, row);
  const topRight = hash(column + 1, row);
  const bottomLeft = hash(column, row + 1);
  const bottomRight = hash(column + 1, row + 1);
  const top = topLeft + (topRight - topLeft) * easedX;
  const bottom = bottomLeft + (bottomRight - bottomLeft) * easedX;
  return top + (bottom - top) * easedY;
};

/**
 * Drawn from `chars`, the letters of `text` (one box each, ex: SplitText's chars), inside
 * `container`, a positioned element. Nothing happens until `reveal()`: call it once the letters are
 * in place (no transforms), and `build()` when they move or resize. Hide the text until the reveal
 * (`color: transparent`), it gives it back. `null` with reduced motion: show the text yourself.
 * To move the drawn text, translate the returned `canvas`, not the letters.
 *
 * Options:
 * - `fill`: called every frame, returns `{ source, x, y, width, height }`: what to draw through the
 *   letters (an image, a video, a canvas) and where, in the container's px. `null` keeps the text's
 *   color (ex: while the media loads)
 * - `hasWave`: false for no idle wave
 * - `blocks`: its block sizes, in place of BLOCKS
 *
 * Without the load's reveal, `enable()` measures it and lets the cursor break it. `dissolve(amount)`,
 * from 0 (as it is) to 1 (gone), breaks it into pixels until it's gone, ex: scrubbed by the scroll
 *
 * @example
 * const pixelName = createPixelText(name, chars, band);
 * gsap.set(name, { color: 'transparent' });
 * timeline.call(() => pixelName?.reveal());
 * new ResizeObserver(() => pixelName?.build()).observe(name);
 * createPixelText(name, chars, band, { fill: () => ({ source: video, x: 0, y: 0, width: 800, height: 450 }) });
 */
export function createPixelText(text, chars, container, { fill, hasWave = true, blocks = BLOCKS } = {}) {
  if (prefersReducedMotion()) return null;

  // Read before it's hidden
  const color = getComputedStyle(text).color;

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  // Under the container's texts: -1 stays above its background when it's a stacking context
  Object.assign(canvas.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    zIndex: '-1',
    pointerEvents: 'none',
    visibility: 'hidden'
  });
  container.append(canvas);
  const context = canvas.getContext('2d');
  // The fill's media tinted by the color, before it's cut to the letters
  const tintCanvas = document.createElement('canvas');
  const tintContext = tintCanvas.getContext('2d');

  // The text drawn sharp, and in blocks of each size (one canvas px per block, `blockLevels`), in
  // its color. All cover whole tiles, a bit past the container
  let sharpCanvas = createCanvas(1, 1);
  let blockLevels = [];
  // Per tile, row by row
  let heat = new Float32Array(0);
  let columns = 0;
  let rows = 0;
  // Each letter's place in the container and its font, measured by build(): `{ letter, left,
  // baseline, style, weight, size, family }`
  let glyphs = [];
  let pixelRatio = 1;
  let isEnabled = false;
  let animationFrame = 0;
  let lastTime = 0;
  // The cursor's last point over the canvas, `null` when it's away
  let previousPointer = null;
  // Seconds since the wave started, `null` when there's none, and where it is in the noise (a new
  // place each time, a new pattern)
  let waveTime = null;
  let waveSeed = 0;
  let isVisible = true;
  // The dissolve asked for (dissolve()), and each tile's turn in it, from 0 (first) to 1
  let dissolveAmount = 0;
  let dissolveTurns = new Float32Array(0);

  /** Measures the letters where they are now and draws the text again, sharp and in each block size */
  const build = () => {
    if (!isEnabled || !text.clientWidth) return;
    const box = container.getBoundingClientRect();
    pixelRatio = Math.min(window.devicePixelRatio, 2);
    columns = Math.ceil(box.width / TILE);
    rows = Math.ceil(box.height / TILE);
    heat = new Float32Array(columns * rows);
    // Partly random, partly by row (top first): see DISSOLVE_CASCADE
    dissolveTurns = Float32Array.from({ length: columns * rows }, (_, index) => {
      const row = Math.floor(index / columns);
      return (1 - DISSOLVE_CASCADE) * Math.random() + (DISSOLVE_CASCADE * row) / Math.max(1, rows - 1);
    });

    canvas.width = Math.round(box.width * pixelRatio);
    canvas.height = Math.round(box.height * pixelRatio);
    canvas.style.width = `${box.width}px`;
    canvas.style.height = `${box.height}px`;
    // Resizing cleared it: mid-dissolve, drawn again
    if (dissolveAmount) start();

    // Each letter at its place in the page, in its own font and on its own baseline: the letters
    // can sit on different lines (ex: the hero's stacked initials). An empty inline-block appended
    // to the letter sits on its baseline. Its left is the text's, not the box's: a block letter
    // (ex: the initials) is wider than its text, which can be centered in it
    const baselineProbe = document.createElement('span');
    baselineProbe.style.display = 'inline-block';
    const range = document.createRange();
    glyphs = chars.map((char) => {
      range.selectNodeContents(char);
      const letterBox = range.getBoundingClientRect();
      char.append(baselineProbe);
      const baseline = baselineProbe.getBoundingClientRect().bottom - box.top;
      baselineProbe.remove();
      const style = getComputedStyle(char);
      return {
        letter: char.textContent ?? '',
        left: letterBox.left - box.left,
        baseline,
        style: style.fontStyle,
        weight: parseFloat(style.fontWeight),
        size: style.fontSize,
        family: style.fontFamily
      };
    });

    // The sharp text, each letter in its own font
    const drawnWidth = columns * TILE;
    const drawnHeight = rows * TILE;
    sharpCanvas = createCanvas(drawnWidth * pixelRatio, drawnHeight * pixelRatio);
    const sharpContext = sharpCanvas.getContext('2d');
    sharpContext.scale(pixelRatio, pixelRatio);
    sharpContext.fillStyle = color;
    glyphs.forEach((glyph) => {
      sharpContext.font = `${glyph.style} ${glyph.weight} ${glyph.size} ${glyph.family}`;
      sharpContext.fillText(glyph.letter, glyph.left, glyph.baseline);
    });

    // Halved step by step down to the biggest block size: a single big step would skip pixels and
    // lose the thin strokes
    const biggestBlock = blocks[blocks.length - 1];
    const halves = [sharpCanvas];
    while (halves[halves.length - 1].width / 2 >= drawnWidth / biggestBlock) {
      const previousHalf = halves[halves.length - 1];
      const half = createCanvas(previousHalf.width / 2, previousHalf.height / 2);
      half.getContext('2d').drawImage(previousHalf, 0, 0, half.width, half.height);
      halves.push(half);
    }

    // One canvas px per block, each the average of what it covers: drawn from the smallest half
    // still at least as wide
    blockLevels = blocks.map((block) => {
      const level = createCanvas(drawnWidth / block, drawnHeight / block);
      const closestHalf = [...halves].reverse().find((half) => half.width >= level.width) ?? sharpCanvas;
      const levelContext = level.getContext('2d');
      levelContext.imageSmoothingQuality = 'high';
      levelContext.drawImage(closestHalf, 0, 0, level.width, level.height);
      return level;
    });
  };

  // The canvas in place of the text, or the text itself
  const show = (isShown) => {
    canvas.style.visibility = isShown ? 'visible' : 'hidden';
    text.style.color = isShown ? 'transparent' : '';
  };

  // The wave, once the cursor has left the text alone for IDLE_DELAY seconds, if it's on screen
  const idleWaveCall = hasWave
    ? gsap.delayedCall(IDLE_DELAY, () => {
        if (!isVisible || !blockLevels.length) return idleWaveCall.restart(true);
        waveTime = 0;
        waveSeed = Math.random() * 1000;
        start();
      })
    : null;
  idleWaveCall?.pause();
  new IntersectionObserver(([entry]) => {
    isVisible = entry.isIntersecting;
    // A fill only redraws while it's seen: back on screen, it starts again
    if (fill && isVisible && blockLevels.length) start();
  }).observe(container);

  // Cools the tiles and draws them, every frame until they're all sharp again
  const draw = (time) => {
    const elapsed = lastTime ? Math.min((time - lastTime) / 1000, MAX_FRAME_TIME) : 0;
    lastTime = time;

    // The wave heats the blobs of noise in its band, before they cool
    if (waveTime !== null) {
      waveTime += elapsed;
      // Starts fully off the left edge
      const waveX = SCAN_SPEED * waveTime - SCAN_WIDTH;
      heat.forEach((tileHeat, index) => {
        const tileCenterX = ((index % columns) + 0.5) * TILE;
        const distance = Math.abs(tileCenterX - waveX);
        if (distance >= SCAN_WIDTH) return;
        // Full at the band's center, soft toward its edges
        const bandStrength = smoothstep(1 - distance / SCAN_WIDTH);
        const tileCenterY = (Math.floor(index / columns) + 0.5) * TILE;
        const blobStrength = progressBetween(
          noise(tileCenterX / NOISE_SIZE + waveSeed, tileCenterY / NOISE_SIZE + waveTime * NOISE_SPEED),
          NOISE_FROM,
          NOISE_TO
        );
        heat[index] = Math.max(tileHeat, SCAN_HEAT * bandStrength * blobStrength);
      });
      // Past the right edge: done, the next one waits for IDLE_DELAY
      if (waveX > columns * TILE + SCAN_WIDTH) {
        waveTime = null;
        idleWaveCall?.restart(true);
      }
    }

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(sharpCanvas, 0, 0);
    context.imageSmoothingEnabled = false;

    // The warm tiles gathered by block size, the hidden ones last: drawn a size at a time rather
    // than a tile at a time (the wave warms the whole text at once, too many draws for a phone).
    // Sparse: a size without tiles has no path and is skipped
    const pathsByLevel = new Array(blocks.length + 1);
    const hiddenLevel = blocks.length;
    let isWarm = waveTime !== null;
    heat.forEach((tileHeat, index) => {
      // The dissolve draws it at least this hot, on its turn: from 0 to HIDDEN over DISSOLVE_RAMP.
      // Not kept in its heat: it follows the scroll both ways, only the cursor's heat lingers
      let dissolveHeat = 0;
      if (dissolveAmount) {
        const turnStart = dissolveTurns[index] * (1 - DISSOLVE_RAMP);
        dissolveHeat = HIDDEN * progressBetween(dissolveAmount, turnStart, turnStart + DISSOLVE_RAMP);
      }
      if (!tileHeat && !dissolveHeat) return;
      const cooledHeat = tileHeat - COOLING * elapsed;
      heat[index] = cooledHeat > MIN_HEAT ? cooledHeat : 0;
      const drawnHeat = Math.max(heat[index], dissolveHeat);
      if (!drawnHeat) return;
      isWarm = true;

      // 0 to 1 is split evenly between the block sizes
      const levelIndex =
        drawnHeat >= HIDDEN ? hiddenLevel : Math.min(blocks.length - 1, Math.floor(drawnHeat * blocks.length));
      const tileX = (index % columns) * TILE;
      const tileY = Math.floor(index / columns) * TILE;
      (pathsByLevel[levelIndex] ??= new Path2D()).rect(
        tileX * pixelRatio,
        tileY * pixelRatio,
        TILE * pixelRatio,
        TILE * pixelRatio
      );
    });

    // Clipped to its tiles: the sharp text cleared and the blocks drawn over, one canvas px
    // stretched to a block (nothing for the hidden ones)
    pathsByLevel.forEach((path, levelIndex) => {
      const level = blockLevels[levelIndex];
      context.save();
      context.clip(path);
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (level) {
        const blockSizeOnCanvas = blocks[levelIndex] * pixelRatio;
        context.drawImage(level, 0, 0, level.width * blockSizeOnCanvas, level.height * blockSizeOnCanvas);
      }
      context.restore();
    });

    // The media multiplied by the color (white becomes the color), then drawn only where the
    // letters and blocks are, keeping their alpha
    const media = fill?.();
    if (media) {
      if (tintCanvas.width !== canvas.width || tintCanvas.height !== canvas.height) {
        Object.assign(tintCanvas, { width: canvas.width, height: canvas.height });
      }
      tintContext.globalCompositeOperation = 'source-over';
      tintContext.clearRect(0, 0, tintCanvas.width, tintCanvas.height);
      tintContext.drawImage(
        media.source,
        media.x * pixelRatio,
        media.y * pixelRatio,
        media.width * pixelRatio,
        media.height * pixelRatio
      );
      tintContext.globalCompositeOperation = 'multiply';
      tintContext.fillStyle = color;
      tintContext.fillRect(0, 0, tintCanvas.width, tintCanvas.height);

      context.globalCompositeOperation = 'source-in';
      context.drawImage(tintCanvas, 0, 0);
      context.globalCompositeOperation = 'source-over';
    }

    const isFillOnScreen = fill && isVisible;
    if (dissolveAmount >= 1 && !isFillOnScreen) {
      // Gone and staying so: drawn empty once, the text stays hidden
      animationFrame = 0;
      lastTime = 0;
    } else if (isWarm || isFillOnScreen) {
      animationFrame = requestAnimationFrame(draw);
    } else {
      animationFrame = 0;
      lastTime = 0;
      show(false);
    }
  };

  // Draws every frame until the tiles are cold
  const start = () => {
    if (animationFrame) return;
    show(true);
    animationFrame = requestAnimationFrame(draw);
  };

  // Heats the tiles around the cursor, along its whole path since the last event: a quick move
  // leaves no gaps. The faster, the hotter
  const onPointerMove = (event) => {
    if (!blockLevels.length) return;
    idleWaveCall?.restart(true);
    // The canvas, not the container: it can be moved (ex: the hero's name on scroll)
    const box = canvas.getBoundingClientRect();
    const pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    const from = previousPointer ?? pointer;
    previousPointer = pointer;

    const distance = Math.hypot(pointer.x - from.x, pointer.y - from.y);
    const strength = gsap.utils.clamp(SLOW_HEAT, 1, distance / FAST);
    const steps = Math.max(1, Math.ceil(distance / BRUSH_STEP));

    for (let step = 1; step <= steps; step++) {
      const brushX = gsap.utils.interpolate(from.x, pointer.x, step / steps);
      const brushY = gsap.utils.interpolate(from.y, pointer.y, step / steps);
      // The tiles the brush's square covers, within the grid
      const firstColumn = Math.max(0, Math.floor((brushX - RADIUS) / TILE));
      const lastColumn = Math.min(columns - 1, Math.floor((brushX + RADIUS) / TILE));
      const firstRow = Math.max(0, Math.floor((brushY - RADIUS) / TILE));
      const lastRow = Math.min(rows - 1, Math.floor((brushY + RADIUS) / TILE));

      for (let row = firstRow; row <= lastRow; row++) {
        for (let column = firstColumn; column <= lastColumn; column++) {
          const tileDistance = Math.hypot((column + 0.5) * TILE - brushX, (row + 0.5) * TILE - brushY);
          if (tileDistance >= RADIUS) continue;
          const index = row * columns + column;
          // Not a hidden tile of the reveal: it would show before its turn
          if (heat[index] >= HIDDEN) continue;
          // Squared: a wide hot core that drops off at the edge, rather than a cone
          heat[index] = Math.max(heat[index], strength * (1 - (tileDistance / RADIUS) ** 2));
        }
      }
    }

    start();
  };
  if (hasMouse()) {
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerleave', () => (previousPointer = null));
  }

  return {
    build,
    /** Can be translated to move the drawn text: the letters stay put, build() measures them */
    canvas,
    /** Shows the text in pixels that resolve, then lets the cursor break it again */
    reveal: () => {
      isEnabled = true;
      build();
      // Hidden, ex: on mobile
      if (!blockLevels.length) return show(false);

      // The screen's center in the container (clientWidth leaves out the scrollbar, like the layout)
      const screenCenterX = document.documentElement.clientWidth / 2 - container.getBoundingClientRect().left;
      const maxDistance = Math.max(screenCenterX, columns * TILE - screenCenterX) || 1;
      heat.forEach((_, index) => {
        const distanceShare = Math.abs(((index % columns) + 0.5) * TILE - screenCenterX) / maxDistance;
        heat[index] = HIDDEN + Math.random() * REVEAL_RANDOM + distanceShare * REVEAL_CASCADE;
      });
      start();
      idleWaveCall?.restart(true);
    },
    /** Measures it and lets the cursor break it, without the reveal */
    enable: () => {
      isEnabled = true;
      build();
    },
    /** Breaks it into pixels, from 0 (as it is, the tiles cool back) to 1 (gone) */
    dissolve: (amount) => {
      if (amount === dissolveAmount || !blockLevels.length) return;
      dissolveAmount = amount;
      start();
    }
  };
}

/**
 * A page's large title in pixels: comes in once the page is uncovered (lib/pageTransition), then
 * breaks under the cursor. Its parent holds the canvas: positioned and isolated. Split once the
 * font is loaded, otherwise the letters are measured with the fallback font
 *
 * @example
 * <div class="relative isolate"><span data-title>404</span></div>
 * createPixelTitle(document.querySelector('[data-title]'));
 */
export function createPixelTitle(title) {
  if (!title?.parentElement) return;
  document.fonts.ready.then(() => {
    const { chars } = SplitText.create(title, { type: 'chars' });
    const pixelTitle = createPixelText(title, chars, title.parentElement);
    if (!pixelTitle) return;
    gsap.set(title, { color: 'transparent' });
    onPageRevealed(() => pixelTitle.reveal());
    new ResizeObserver(() => pixelTitle.build()).observe(title);
  });
}
