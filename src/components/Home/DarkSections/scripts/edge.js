import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { hasMouse, prefersReducedMotion } from '@/lib/motion';
import { BLOCKS, MIN_HEAT, NOISE_SIZE, TILE, noise } from '@/lib/pixelText';
import {
  COOLING,
  DASH_GAP,
  DASH_LENGTH,
  FAST_SCROLL,
  MAX_FRAME_TIME,
  blockOpacity,
  blockSizeFor,
  brushLines,
  drawLineBlocks,
  gridLineXs,
  scrollBlobAt
} from './face';

/**
 * The "edge": the black rising over the last screen of Capabilities, on
 * the `[data-dark-edge]` canvas that lives in Capabilities.astro. A wavy front pushed by noise
 * clouds, sharp away from the front and broken into pixel blocks along it (like lib/pixelText).
 * Its grid lines heat up under the cursor and the scroll like the dark face's (face.js), so the
 * white grid turns into the black one with the same behavior.
 * After each draw it fires a bubbling `rollchange` event so the Capabilities WebGL roll re-uploads it.
 * Uses GSAP ScrollTrigger, lib/pixelText's noise and blocks, and the dark face's grid lines (face.js).
 */

gsap.registerPlugin(ScrollTrigger);

const { clamp, interpolate, random } = gsap.utils;

// ─── Front ──────────────────────────────────────────────────────────────────────────────────────
// How far the noise clouds push the edge up and down, as a share of the band's height
const CLOUD_SWING = 0.27;
// Finer noise on top of the clouds (islands and holes): its blob size and its push, in px
const DETAIL_NOISE_SIZE = 94;
const DETAIL_SWING = 56;
// Offset into the noise so the detail doesn't line up with the clouds
const DETAIL_NOISE_OFFSET = 50;
// Soft fade across the edge, in px (most greys come from the blocks, not this)
const EDGE_SOFTNESS = 12;
// The front's wave: its height and its length, in px
const WAVE_HEIGHT = 20;
const WAVE_LENGTH = 520;
// How far the noise drifts over the whole rise, in blob sizes
const NOISE_DRIFT = 1.5;
// The clouds are computed on a grid of cells this size, in px, then smoothed when scaled up
const CLOUD_CELL_SIZE = 4;

// ─── Blocks ─────────────────────────────────────────────────────────────────────────────────────
// Tile rows per layer. Each layer gets a random strength between the min and max (0 to 1)
const LAYER_ROWS = 2;
const LAYER_STRENGTH_MIN = 0.7;
const LAYER_STRENGTH_MAX = 1;
// Each tile takes a random share of its layer's strength, from this to 1
const TILE_SHARE_MIN = 0.5;
// Distance from the edge where tiles stop breaking into blocks, in px
const BREAK_DISTANCE = 140;

// ─── Scroll ─────────────────────────────────────────────────────────────────────────────────────
// Ease of the rise over the scroll (GSAP ease)
const RISE_EASE = 'none';
// How long the rise trails the scroll, in s (ScrollTrigger scrub)
const RISE_SCRUB = 0.6;
// Progress shown with reduced motion: the black stays low, it would hide the content
const REDUCED_MOTION_PROGRESS = 0;

const createCanvas = (width, height) =>
  Object.assign(document.createElement('canvas'), { width: Math.max(1, width), height: Math.max(1, height) });

/**
 * Starts the edge on `canvas`. `fill` is the dark sections' black layer, read for its colors.
 */
export function createDarkEdge(canvas, fill) {
  const context = canvas.getContext('2d');
  if (!context) return;

  const isStill = prefersReducedMotion();
  const hasCursor = !isStill && hasMouse();
  // Low-res alpha map of the clouds (one px per cloud cell)
  const cloudCells = createCanvas(1, 1);
  const cloudCellsContext = cloudCells.getContext('2d');
  // The clouds scaled up to the canvas, sharp, with the grid lines drawn over the black
  const sharpLayer = createCanvas(1, 1);
  const sharpContext = sharpLayer.getContext('2d');
  // The rising black at the current progress, without the grid line blocks (drawn on each frame)
  const blackLayer = createCanvas(1, 1);
  const blackContext = blackLayer.getContext('2d');
  // One canvas per block size: each of its px is one block, averaging what it covers
  let blockLevels = [];
  // Random strength of each tile (tileStrengths[row * tileColumns + column])
  let tileStrengths = new Float32Array(0);
  let tileColumns = 0;
  let tileRows = 0;
  let bandHeight = 0;
  let pixelRatio = 1;
  // The cloud cells' pixels: the black's color set once in build(), only the alpha is drawn
  let cloudImage = new ImageData(1, 1);
  // The grid lines, drawn in the black up to the front, like the dark face continues them:
  // their x on the canvas, colors, and where the dashes start (fixed to the page)
  let lineXs = [];
  let lineColor = '';
  let blockColor = '';
  let blackColor = '';
  let dashOffset = 0;
  let canvasPageTop = 0;
  // Per grid line and tile row: the block index the edge gives the tile (-1: none), and the heat
  // the cursor left there (0 to 1, cools down)
  let edgeBlockByLine = [];
  let heatByLine = [];
  // Scroll heat of the current frame (0 to 1), and what the frame loop compares against
  let scrollHeat = 0;
  let lastScrollY = window.scrollY;
  let lastTime = 0;
  let lastPointer = null;
  let wasHeated = false;

  // The front's y at `x`, in px from the band's top. Progress 0 = lowest (whole edge, blocks
  // included, below the band's bottom), 1 = highest (above its top)
  const frontAt = (x, progress) => {
    const margin = (bandHeight * CLOUD_SWING + WAVE_HEIGHT + DETAIL_SWING) / 2 + Math.max(BREAK_DISTANCE, EDGE_SOFTNESS);
    const wave = WAVE_HEIGHT * (noise(x / WAVE_LENGTH, progress * NOISE_DRIFT) - 0.5);
    return interpolate(bandHeight - margin, margin, progress) + wave;
  };

  // The edge's y at a point: the front pushed by the clouds and the detail noise
  const edgeAt = (x, y, progress, front = frontAt(x, progress)) => {
    const drift = progress * NOISE_DRIFT;
    const cloudPush = bandHeight * CLOUD_SWING * (noise(x / NOISE_SIZE, y / NOISE_SIZE - drift) - 0.5);
    const detailPush =
      DETAIL_SWING * (noise(x / DETAIL_NOISE_SIZE + DETAIL_NOISE_OFFSET, y / DETAIL_NOISE_SIZE - drift * 2) - 0.5);
    return front + cloudPush + detailPush;
  };

  const draw = (progress) => {
    // 1. Clouds: black below the edge, per cloud cell. Far from the front (beyond what the clouds
    //    and the fade can reach) a cell is fully white or black without reading the noise
    const maxSwing = (bandHeight * CLOUD_SWING + DETAIL_SWING) / 2 + EDGE_SOFTNESS;
    for (let cellX = 0; cellX < cloudCells.width; cellX++) {
      const x = (cellX + 0.5) * CLOUD_CELL_SIZE;
      const front = frontAt(x, progress);
      for (let cellY = 0; cellY < cloudCells.height; cellY++) {
        const y = (cellY + 0.5) * CLOUD_CELL_SIZE;
        let alpha;
        if (y < front - maxSwing) alpha = 0;
        else if (y > front + maxSwing) alpha = 255;
        else {
          // Smoothstep across the soft edge
          const fade = clamp(0, 1, ((y - edgeAt(x, y, progress, front)) / EDGE_SOFTNESS + 1) / 2);
          alpha = 255 * (fade * fade * (3 - 2 * fade));
        }
        cloudImage.data[(cellY * cloudCells.width + cellX) * 4 + 3] = alpha;
      }
    }
    cloudCellsContext.putImageData(cloudImage, 0, 0);

    // 2. Sharp layer: the clouds scaled up, then the dashed grid lines over the black only
    sharpContext.clearRect(0, 0, sharpLayer.width, sharpLayer.height);
    sharpContext.imageSmoothingQuality = 'high';
    sharpContext.drawImage(
      cloudCells,
      0,
      0,
      cloudCells.width * CLOUD_CELL_SIZE * pixelRatio,
      cloudCells.height * CLOUD_CELL_SIZE * pixelRatio
    );
    sharpContext.save();
    sharpContext.globalCompositeOperation = 'source-atop';
    sharpContext.strokeStyle = lineColor;
    sharpContext.lineWidth = pixelRatio;
    sharpContext.setLineDash([DASH_LENGTH * pixelRatio, DASH_GAP * pixelRatio]);
    sharpContext.lineDashOffset = dashOffset * pixelRatio;
    sharpContext.beginPath();
    lineXs.forEach((x) => {
      sharpContext.moveTo((x + 0.5) * pixelRatio, 0);
      sharpContext.lineTo((x + 0.5) * pixelRatio, sharpLayer.height);
    });
    sharpContext.stroke();
    sharpContext.restore();

    // 3. Each block size: the sharp layer shrunk so one px averages one block
    blockLevels.forEach((level) => {
      const levelContext = level.getContext('2d');
      levelContext.clearRect(0, 0, level.width, level.height);
      levelContext.imageSmoothingQuality = 'high';
      levelContext.drawImage(sharpLayer, 0, 0, level.width, level.height);
    });

    // 4. Tiles near the edge, grouped by block size (heat = closeness × the tile's strength),
    //    and the block index of the grid line tiles they contain
    const tilePathsByBlock = [];
    edgeBlockByLine.forEach((rows) => rows.fill(-1));
    for (let column = 0; column < tileColumns; column++) {
      const x = (column + 0.5) * TILE;
      for (let row = 0; row < tileRows; row++) {
        const y = (row + 0.5) * TILE;
        const closeness = 1 - Math.abs(y - edgeAt(x, y, progress)) / BREAK_DISTANCE;
        if (closeness <= 0) continue;
        const heat = closeness * tileStrengths[row * tileColumns + column];
        if (heat < MIN_HEAT) continue;
        const blockIndex = Math.min(BLOCKS.length - 1, Math.floor(heat * BLOCKS.length));
        tilePathsByBlock[blockIndex] ??= new Path2D();
        tilePathsByBlock[blockIndex].rect(column * TILE * pixelRatio, row * TILE * pixelRatio, TILE * pixelRatio, TILE * pixelRatio);
        lineXs.forEach((lineX, line) => {
          if (Math.floor(lineX / TILE) === column) edgeBlockByLine[line][row] = blockIndex;
        });
      }
    }

    // 5. The black layer: the sharp layer, then each block size inside its tiles (one level px
    //    stretched to a block)
    blackContext.clearRect(0, 0, blackLayer.width, blackLayer.height);
    blackContext.drawImage(sharpLayer, 0, 0);
    blackContext.imageSmoothingEnabled = false;
    tilePathsByBlock.forEach((path, blockIndex) => {
      const scale = BLOCKS[blockIndex] * pixelRatio;
      const level = blockLevels[blockIndex];
      blackContext.save();
      blackContext.clip(path);
      blackContext.clearRect(0, 0, blackLayer.width, blackLayer.height);
      blackContext.drawImage(level, 0, 0, level.width * scale, level.height * scale);
      blackContext.restore();
    });

    // With motion, the frame loop shows it (with the line blocks) on its next tick
    if (isStill) showFrame();
    else isBlackChanged = true;
  };

  // 6. The canvas: the black layer, then the grid line tiles broken into blocks, over the black
  //    only. A tile breaks as much as the hottest of: the edge, the cursor, the scroll
  const showFrame = () => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(blackLayer, 0, 0);
    context.save();
    context.globalCompositeOperation = 'source-atop';
    lineXs.forEach((x, line) => {
      for (let row = 0; row < tileRows; row++) {
        const tileTop = row * TILE;
        const heat = Math.max(heatByLine[line][row], scrollHeat * scrollBlobAt(x, tileTop + canvasPageTop));
        const edgeBlockSize = BLOCKS[edgeBlockByLine[line][row]] ?? 0;
        const blockSize = Math.max(edgeBlockSize, heat < MIN_HEAT ? 0 : blockSizeFor(heat));
        if (!blockSize) continue;
        // Away from the edge the dashes are still sharp: cover them first, like the dark face does
        if (!edgeBlockSize) {
          context.globalAlpha = 1;
          context.fillStyle = blackColor;
          context.fillRect((x - 1) * pixelRatio, tileTop * pixelRatio, 3 * pixelRatio, TILE * pixelRatio);
        }
        context.globalAlpha = blockOpacity(blockSize);
        context.fillStyle = blockColor;
        drawLineBlocks(context, x, tileTop, blockSize, canvasPageTop, pixelRatio);
      }
    });
    context.restore();

    // The Capabilities roll (scripts/canvas.js) listens for this to copy the canvas again
    canvas.dispatchEvent(new Event('rollchange', { bubbles: true }));
  };

  // The frame loop, while the band is on screen: cools the cursor's heat, reads the scroll's, and
  // shows a new frame when the black moved or a tile is (or just stopped being) hot
  let isBlackChanged = false;
  const tick = () => {
    const time = gsap.ticker.time;
    const elapsed = lastTime ? Math.min(time - lastTime, MAX_FRAME_TIME) : 0;
    lastTime = time;
    scrollHeat = Math.min(1, Math.abs(window.scrollY - lastScrollY) / FAST_SCROLL);
    lastScrollY = window.scrollY;

    let isHeated = scrollHeat > 0;
    heatByLine.forEach((rows) => {
      for (let row = 0; row < rows.length; row++) {
        const cooled = rows[row] - COOLING * elapsed;
        rows[row] = cooled > MIN_HEAT ? cooled : 0;
        if (rows[row]) isHeated = true;
      }
    });

    if (isBlackChanged || isHeated || wasHeated) showFrame();
    isBlackChanged = false;
    wasHeated = isHeated;
  };

  // The cursor in the canvas' px: its box moves with the page, so it's read on every move
  const onPointerMove = (event) => {
    const box = canvas.getBoundingClientRect();
    const pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    brushLines(heatByLine, lineXs, lastPointer ?? pointer, pointer);
    lastPointer = pointer;
  };

  // Sizes the canvas to the band, the work canvases to whole tiles (a little past its right and
  // bottom), and rolls new random layer strengths
  const build = () => {
    const box = canvas.getBoundingClientRect();
    bandHeight = box.height;
    pixelRatio = Math.min(window.devicePixelRatio, 2);
    tileColumns = Math.ceil(box.width / TILE);
    tileRows = Math.ceil(bandHeight / TILE);
    canvas.width = Math.round(box.width * pixelRatio);
    canvas.height = Math.round(bandHeight * pixelRatio);
    blackLayer.width = canvas.width;
    blackLayer.height = canvas.height;
    sharpLayer.width = tileColumns * TILE * pixelRatio;
    sharpLayer.height = tileRows * TILE * pixelRatio;
    cloudCells.width = Math.ceil((tileColumns * TILE) / CLOUD_CELL_SIZE);
    cloudCells.height = Math.ceil((tileRows * TILE) / CLOUD_CELL_SIZE);
    // As in lib/pixelText: the last blocks are cut at the right and bottom
    blockLevels = BLOCKS.map((blockSize) => createCanvas((tileColumns * TILE) / blockSize, (tileRows * TILE) / blockSize));

    const layerStrengths = Array.from({ length: Math.ceil(tileRows / LAYER_ROWS) }, () =>
      random(LAYER_STRENGTH_MIN, LAYER_STRENGTH_MAX)
    );
    tileStrengths = Float32Array.from(
      { length: tileColumns * tileRows },
      (_, tile) => layerStrengths[Math.floor(tile / tileColumns / LAYER_ROWS)] * random(TILE_SHARE_MIN, 1)
    );

    const blackRgb = (getComputedStyle(fill).backgroundColor.match(/\d+/g) ?? ['0', '0', '0']).slice(0, 3).map(Number);
    cloudImage = new ImageData(cloudCells.width, cloudCells.height);
    for (let pixel = 0; pixel < cloudImage.data.length; pixel += 4) cloudImage.data.set(blackRgb, pixel);
    lineXs = gridLineXs().map((x) => x - box.left);
    edgeBlockByLine = lineXs.map(() => new Int8Array(tileRows).fill(-1));
    heatByLine = lineXs.map(() => new Float32Array(tileRows));
    blackColor = getComputedStyle(fill).backgroundColor;
    lineColor = getComputedStyle(fill).getPropertyValue('--color-light').trim();
    canvasPageTop = box.top + window.scrollY;
    dashOffset = canvasPageTop % (DASH_LENGTH + DASH_GAP);
    blockColor = getComputedStyle(fill).getPropertyValue('--color-mid').trim();
  };

  // The rise is scrubbed by the scroll across the band; each update redraws. Rebuilt on refresh
  const band = { progress: isStill ? REDUCED_MOTION_PROGRESS : 0 };
  const scrollTrigger = {
    trigger: canvas,
    start: '50% 110%',
    end: '50% top',
    onRefresh: () => {
      build();
      draw(band.progress);
    }
  };

  if (isStill) {
    ScrollTrigger.create(scrollTrigger);
    return;
  }
  gsap.to(band, {
    progress: 1,
    ease: RISE_EASE,
    onUpdate: () => draw(band.progress),
    scrollTrigger: { ...scrollTrigger, scrub: RISE_SCRUB }
  });

  // The frame loop and the cursor only run while the band is on screen
  new IntersectionObserver(([entry]) => {
    gsap.ticker.remove(tick);
    window.removeEventListener('pointermove', onPointerMove);
    lastPointer = null;
    lastTime = 0;
    lastScrollY = window.scrollY;
    if (!entry.isIntersecting) return;
    gsap.ticker.add(tick);
    if (hasCursor) window.addEventListener('pointermove', onPointerMove, { passive: true });
  }).observe(canvas);
}
