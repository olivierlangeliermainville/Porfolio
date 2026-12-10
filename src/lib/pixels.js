/**
 * The media effect shared by Work, Trials and About: away from the action, the media are grey and
 * pixelated; they resolve to sharp and in color when the action reaches them. The cursor breaks
 * them into pixels again, like the hero's name (lib/pixelText). Used by Home/Work/scripts
 * (desktop.js, mobile.js), Home/Trials (Trials.astro, scripts/tape.js). Depends on gsap.
 *
 * A canvas over each media, as many px as its copy (see COPY_SIZE), stretched without smoothing.
 * The copy is cut in tiles, each drawn sharp (cleared: the media itself shows) or in square blocks,
 * each block the average color of what it covers. A tile's blocks are the biggest of:
 * - the size the section asks for (`draw`), more or less at random per tile (SPREAD): the blocks
 *   come in mixed sizes, and the tiles turn sharp one by one, scattered
 * - the cursor's heat, which fades on its own
 *
 * Each media is copied once, cropped like its object-cover, and halved for each block size
 * (`levels`): each halving averages 4 px, instead of skipping pixels. A video is copied again when
 * its frame changes (it loads, pauses, seeks), and every frame while the cursor heats it.
 */
import gsap from 'gsap';
import { hasMouse, prefersReducedMotion } from '@/lib/motion';

// ─── Color ────────────────────────────────────────────────────────────────────────────────────
// Quick to grey, smooth to color. Durations in seconds
const MEDIA_COLOR_OUT_DURATION = 0.4;
const MEDIA_COLOR_OUT_EASE = 'power2.in';
const MEDIA_COLOR_IN_DURATION = 0.9;
const MEDIA_COLOR_IN_EASE = 'sine.out';

// ─── Distance to the action ───────────────────────────────────────────────────────────────────
// Block size in screen px: MEDIA_PIXEL_MIN on the action, MEDIA_PIXEL_MAX from MEDIA_PIXEL_RANGE
// away (a share of the screen height) and beyond, eased between (see getPixelSize)
const MEDIA_PIXEL_MIN = 6;
export const MEDIA_PIXEL_MAX = 18;
const MEDIA_PIXEL_RANGE = 0.8;
const easePixelSize = gsap.parseEase('power1.out');

// ─── Tiles ────────────────────────────────────────────────────────────────────────────────────
// Width in px of the copy a media is drawn from (its height for a portrait media): its finest
// blocks are one copy px. The bigger, the finer the blocks can get, and the more work per frame
const COPY_SIZE = 256;
// Size of a tile, in copy px. Its blocks are 1, 2, 4, 8 or 16 copy px: they divide it, so the
// blocks of neighbouring tiles line up
const TILE_SIZE = 16;
// Under this block size, in screen px, a tile is sharp
const SHARP_UNDER = 1.5;
// How much each tile's blocks differ from the size asked, at random. 0.6 = from 40% to 160% of it.
// 0 = every tile the same, the whole media resolves at once
const SPREAD = 0.6;
// The value of `drawnLevels` for a tile not drawn yet (0 is sharp, n + 1 is level n)
const NOT_DRAWN = 255;

// ─── Cursor (like lib/pixelText) ──────────────────────────────────────────────────────────────
// Radius of the brush, in screen px. Tiles at its center get the full heat, fading to its edge
const HOVER_RADIUS = 90;
// Block size at full heat, in screen px. A tile's heat goes from 1 (the hottest) to 0
const HOVER_PIXEL = 24;
// Heat lost per second. Lower = longer trail
const COOLING = 1;
// Below this, a tile's heat drops to 0
const MIN_HEAT = 0.04;
// Mouse movement (px between two move events) that gives full heat, and the heat of a slow one
const FAST = 10;
const SLOW_HEAT = 0.3;
// Distance between two brush stamps along the cursor's path, in screen px
const BRUSH_STEP = 8;
// Longest time step of one frame, in seconds: after a stalled frame the heat doesn't jump ahead
const MAX_FRAME_TIME = 0.1;

/**
 * The block size of a media `distance` px from the action. `mix` resolves it: 1 pixelated, 0 sharp
 */
export const getPixelSize = (distance, mix) => {
  const distanceShare = easePixelSize(gsap.utils.clamp(0, 1, distance / (window.innerHeight * MEDIA_PIXEL_RANGE)));
  return mix * gsap.utils.interpolate(MEDIA_PIXEL_MIN, MEDIA_PIXEL_MAX, distanceShare);
};

/**
 * Adds a color switch to a timeline, at its "switch" label: `targets[active]` to color, the others
 * to grey. `getVars` gives the end state of each side. `isAnimated` false: right away
 *
 * @example
 * addColorSwitch(timeline, mixes, active, true, (isColor) => ({ value: isColor ? 0 : 1 }));
 */
export function addColorSwitch(timeline, targets, active, isAnimated, getVars) {
  [false, true].forEach((isColor) => {
    const duration = isColor ? MEDIA_COLOR_IN_DURATION : MEDIA_COLOR_OUT_DURATION;
    timeline.to(
      targets.filter((_, targetIndex) => (targetIndex === active) === isColor),
      {
        ...getVars(isColor),
        duration: isAnimated ? duration : 0,
        ease: isColor ? MEDIA_COLOR_IN_EASE : MEDIA_COLOR_OUT_EASE
      },
      'switch'
    );
  });
}

const createCanvas = (width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

/**
 * Puts a pixel layer over each media and returns `{ draw, reset, destroy }`.
 *
 * Options:
 * - `alphaThreshold` (0 to 255): for drawings on transparency, like line icons. Each block is
 *   either fully on or off, at whether its average opacity is above it: averaged, thin lines on
 *   nothing would turn into a soft grey glow rather than pixels
 * - `cursor` false: the cursor leaves them sharp, only `draw` pixelates them
 *
 * @example
 * const pixels = createPixels(mediaItems);
 * const iconPixels = createPixels(icons, { alphaThreshold: 80 });
 * const coverPixels = createPixels(covers, { cursor: false });
 */
export function createPixels(mediaItems, { alphaThreshold = 0, cursor = true } = {}) {
  // One layer per media: its canvas and the state of its tiles
  const layers = mediaItems.map((item) => {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      imageRendering: 'pixelated',
      pointerEvents: 'none',
      visibility: 'hidden'
    });
    item.append(canvas);

    return {
      item,
      source: item.querySelector('img, video'),
      canvas,
      context: canvas.getContext('2d'),
      // The copy, then its halves: level n has blocks of 2^n copy px
      levels: [],
      columns: 0,
      // Per tile: its heat, its random share of SPREAD, and the level drawn on the canvas (see
      // NOT_DRAWN)
      heat: new Float32Array(0),
      tileRandoms: new Float32Array(0),
      drawnLevels: new Uint8Array(0),
      // The last block size asked for and the media's width on screen, both in screen px
      blockSize: 0,
      screenWidth: 0,
      isShown: false,
      isWarm: false,
      // The cursor's last point over the media, `null` when it's away
      previousPointer: null
    };
  });

  const show = (layer, isShown) => {
    if (layer.isShown === isShown) return;
    layer.isShown = isShown;
    // Shown as its media is: `inherit`, not `visible`, which would show it over a hidden media (a
    // trial's other media, stacked under the one shown)
    layer.canvas.style.visibility = isShown ? 'inherit' : 'hidden';
  };

  /** Copies the media and its halves if it isn't done yet. false while the media isn't loaded */
  const prepare = (layer) => {
    if (layer.levels.length) return true;

    const { source, item } = layer;
    const isVideoSource = source instanceof HTMLVideoElement;
    const isLoaded = isVideoSource
      ? source.readyState >= 2 && source.videoWidth > 0
      : !!source && source.complete && source.naturalWidth > 0;
    if (!isLoaded || !source || !item.offsetHeight) return false;

    const sourceWidth = isVideoSource ? source.videoWidth : source.naturalWidth;
    const sourceHeight = isVideoSource ? source.videoHeight : source.naturalHeight;

    // Cropped like object-cover in the media's box
    const boxRatio = item.offsetWidth / item.offsetHeight;
    let cropWidth = sourceWidth;
    let cropHeight = sourceHeight;
    if (sourceWidth / sourceHeight > boxRatio) cropWidth = sourceHeight * boxRatio;
    else cropHeight = sourceWidth / boxRatio;

    const copyWidth = Math.round(boxRatio >= 1 ? COPY_SIZE : COPY_SIZE * boxRatio);
    const copyHeight = Math.round(copyWidth / boxRatio);

    // Halved step by step from the source down to about the copy's size: a single big step would
    // skip pixels
    let from = source;
    let fromX = (sourceWidth - cropWidth) / 2;
    let fromY = (sourceHeight - cropHeight) / 2;
    let fromWidth = cropWidth;
    let fromHeight = cropHeight;
    while (fromWidth / 2 > copyWidth) {
      const half = createCanvas(fromWidth / 2, fromHeight / 2);
      half.getContext('2d').drawImage(from, fromX, fromY, fromWidth, fromHeight, 0, 0, half.width, half.height);
      from = half;
      [fromX, fromY, fromWidth, fromHeight] = [0, 0, half.width, half.height];
    }

    const copy = createCanvas(copyWidth, copyHeight);
    copy.getContext('2d').drawImage(from, fromX, fromY, fromWidth, fromHeight, 0, 0, copyWidth, copyHeight);
    const levels = [copy];
    // Each level's px is a block twice the previous one's, up to TILE_SIZE. Rounded up: the last
    // row and column of blocks cover the copy's edge
    while (2 ** levels.length <= TILE_SIZE) {
      const previousLevel = levels[levels.length - 1];
      const half = createCanvas(Math.ceil(previousLevel.width / 2), Math.ceil(previousLevel.height / 2));
      const halfContext = half.getContext('2d');
      halfContext.imageSmoothingQuality = 'high';
      halfContext.drawImage(previousLevel, 0, 0, half.width * 2, half.height * 2, 0, 0, half.width, half.height);
      levels.push(half);
    }
    layer.levels = levels;

    // Each block fully on or off (see alphaThreshold)
    if (alphaThreshold) {
      levels.forEach((level) => {
        const levelContext = level.getContext('2d');
        const image = levelContext.getImageData(0, 0, level.width, level.height);
        // Every 4th byte, from the 4th, is an alpha
        for (let alphaIndex = 3; alphaIndex < image.data.length; alphaIndex += 4) {
          image.data[alphaIndex] = image.data[alphaIndex] > alphaThreshold ? 255 : 0;
        }
        levelContext.putImageData(image, 0, 0);
      });
    }

    // Resizing clears the canvas: every tile is drawn again
    layer.canvas.width = copy.width;
    layer.canvas.height = copy.height;
    layer.columns = Math.ceil(copy.width / TILE_SIZE);
    const tileCount = layer.columns * Math.ceil(copy.height / TILE_SIZE);
    if (layer.heat.length !== tileCount) {
      layer.heat = new Float32Array(tileCount);
      layer.tileRandoms = Float32Array.from({ length: tileCount }, Math.random);
      layer.drawnLevels = new Uint8Array(tileCount);
    }
    layer.drawnLevels.fill(NOT_DRAWN);
    return true;
  };

  /** Draws the tiles whose blocks changed since the last time */
  const render = (layer) => {
    if (!layer.screenWidth || !prepare(layer)) return show(layer, false);
    const { levels, columns, heat, tileRandoms, drawnLevels, context, blockSize } = layer;
    const [copy] = levels;
    const screenPxPerCopyPx = layer.screenWidth / copy.width;
    context.imageSmoothingEnabled = false;

    let isPixelated = false;
    heat.forEach((tileHeat, index) => {
      // From -1 to 1, this tile's own offset from the size asked
      const randomOffset = tileRandoms[index] * 2 - 1;
      const tileBlockSize = Math.max(blockSize * (1 + SPREAD * randomOffset), tileHeat * HOVER_PIXEL);
      // The biggest level whose blocks fit in it (level n: 2^n copy px), -1 for sharp
      const level =
        tileBlockSize < SHARP_UNDER
          ? -1
          : gsap.utils.clamp(0, levels.length - 1, Math.floor(Math.log2(tileBlockSize / screenPxPerCopyPx)));
      if (level >= 0) isPixelated = true;
      if (drawnLevels[index] === level + 1) return;
      drawnLevels[index] = level + 1;

      const tileX = (index % columns) * TILE_SIZE;
      const tileY = Math.floor(index / columns) * TILE_SIZE;
      const tileWidth = Math.min(TILE_SIZE, copy.width - tileX);
      const tileHeight = Math.min(TILE_SIZE, copy.height - tileY);
      context.clearRect(tileX, tileY, tileWidth, tileHeight);
      if (level < 0) return;
      // The tile's part of its level, each level px stretched to a block
      const levelBlockSize = 2 ** level;
      context.drawImage(
        levels[level],
        tileX / levelBlockSize,
        tileY / levelBlockSize,
        tileWidth / levelBlockSize,
        tileHeight / levelBlockSize,
        tileX,
        tileY,
        tileWidth,
        tileHeight
      );
    });
    show(layer, isPixelated);
  };

  /**
   * Draws a media in blocks of about `size` px (see SPREAD), for its `width` on screen. Under
   * SHARP_UNDER it's sharp: the media itself shows. `force`: copy it again first
   */
  const draw = (itemIndex, size, width, force = false) => {
    const layer = layers[itemIndex];
    layer.blockSize = size;
    layer.screenWidth = width;
    if (force) layer.levels = [];
    // Sharp and staying so: nothing to draw
    if (!layer.isShown && !layer.isWarm && size * (1 + SPREAD) < SHARP_UNDER) return;
    render(layer);
  };

  // Cools the heated media and draws them, every frame until they're all cold
  let animationFrame = 0;
  let lastTime = 0;
  const tick = (time) => {
    const elapsed = lastTime ? Math.min((time - lastTime) / 1000, MAX_FRAME_TIME) : 0;
    lastTime = time;
    layers.forEach((layer) => {
      if (!layer.isWarm) return;
      layer.isWarm = false;
      layer.heat.forEach((tileHeat, index) => {
        if (!tileHeat) return;
        const cooledHeat = tileHeat - COOLING * elapsed;
        layer.heat[index] = cooledHeat > MIN_HEAT ? cooledHeat : 0;
        if (layer.heat[index]) layer.isWarm = true;
      });
      // A playing video: its frame changed
      if (layer.source instanceof HTMLVideoElement && !layer.source.paused) layer.levels = [];
      render(layer);
    });
    if (layers.some((layer) => layer.isWarm)) {
      animationFrame = requestAnimationFrame(tick);
    } else {
      animationFrame = 0;
      lastTime = 0;
    }
  };

  // Heats the tiles around the cursor, along its whole path since the last event: a quick move
  // leaves no gaps. The faster, the hotter. Listened on the page: the media are under buttons and
  // other elements
  const onPointerMove = (event) => {
    layers.forEach((layer) => {
      const box = layer.item.getBoundingClientRect();
      const pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
      const isOverMedia = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= box.width && pointer.y <= box.height;
      if (!isOverMedia || !prepare(layer)) {
        layer.previousPointer = null;
        return;
      }
      const from = layer.previousPointer ?? pointer;
      layer.previousPointer = pointer;

      const distance = Math.hypot(pointer.x - from.x, pointer.y - from.y);
      const strength = gsap.utils.clamp(SLOW_HEAT, 1, distance / FAST);
      // In copy px from here
      const copyPxPerScreenPx = layer.levels[0].width / box.width;
      const radius = HOVER_RADIUS * copyPxPerScreenPx;
      const { heat, columns } = layer;
      const rows = heat.length / columns;
      const steps = Math.max(1, Math.ceil(distance / BRUSH_STEP));

      for (let step = 1; step <= steps; step++) {
        const brushX = gsap.utils.interpolate(from.x, pointer.x, step / steps) * copyPxPerScreenPx;
        const brushY = gsap.utils.interpolate(from.y, pointer.y, step / steps) * copyPxPerScreenPx;
        // The tiles the brush's square covers, within the grid
        const firstColumn = Math.max(0, Math.floor((brushX - radius) / TILE_SIZE));
        const lastColumn = Math.min(columns - 1, Math.floor((brushX + radius) / TILE_SIZE));
        const firstRow = Math.max(0, Math.floor((brushY - radius) / TILE_SIZE));
        const lastRow = Math.min(rows - 1, Math.floor((brushY + radius) / TILE_SIZE));
        for (let row = firstRow; row <= lastRow; row++) {
          for (let column = firstColumn; column <= lastColumn; column++) {
            const tileDistance = Math.hypot((column + 0.5) * TILE_SIZE - brushX, (row + 0.5) * TILE_SIZE - brushY);
            if (tileDistance >= radius) continue;
            const index = row * columns + column;
            // Squared: a wide hot core that drops off at the edge, rather than a cone
            heat[index] = Math.max(heat[index], strength * (1 - (tileDistance / radius) ** 2));
          }
        }
      }
      layer.isWarm = true;
    });
    if (!animationFrame && layers.some((layer) => layer.isWarm)) animationFrame = requestAnimationFrame(tick);
  };
  const hasCursor = cursor && hasMouse() && !prefersReducedMotion();
  if (hasCursor) window.addEventListener('pointermove', onPointerMove, { passive: true });

  // A new image or video frame: copy it again. Each returns its own cleanup
  const removeSourceListeners = layers.map((layer) => {
    const redraw = () => {
      layer.levels = [];
      render(layer);
    };
    const events = layer.source instanceof HTMLVideoElement ? ['loadeddata', 'pause', 'seeked'] : ['load'];
    events.forEach((event) => layer.source?.addEventListener(event, redraw));
    return () => events.forEach((event) => layer.source?.removeEventListener(event, redraw));
  });

  /** After a resize, the boxes changed: copy every media again on the next draw */
  const reset = () =>
    layers.forEach((layer) => {
      layer.levels = [];
    });

  /** Removes the canvases and listeners, the media show as they are */
  const destroy = () => {
    if (hasCursor) window.removeEventListener('pointermove', onPointerMove);
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    removeSourceListeners.forEach((removeListeners) => removeListeners());
    layers.forEach((layer) => layer.canvas.remove());
  };

  return { draw, reset, destroy };
}
