import gsap from 'gsap';
import { prefersReducedMotion } from '@/lib/motion';

/**
 * The media effect shared by Work, Trials and About: away from the action, the media are grey and
 * pixelated, they resolve to sharp and in color when it reaches them. The cursor breaks them into
 * pixels again, like the hero's name (lib/pixelText).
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

// The color: quick to grey, smooth to color. Durations in seconds
const MEDIA_COLOR_OUT_DURATION = 0.4;
const MEDIA_COLOR_OUT_EASE = 'power2.in';
const MEDIA_COLOR_IN_DURATION = 0.9;
const MEDIA_COLOR_IN_EASE = 'sine.out';

// The pixels, more with the distance from the action: blocks of MEDIA_PIXEL_MIN px on it,
// MEDIA_PIXEL_MAX px from MEDIA_PIXEL_RANGE away (a share of the screen height), eased between
const MEDIA_PIXEL_MIN = 6;
export const MEDIA_PIXEL_MAX = 18;
const MEDIA_PIXEL_RANGE = 0.8;
const easePixel = gsap.parseEase('power1.out');

// ─── Tiles ────────────────────────────────────────────────────────────────────────────────────
// Width in px of the copy a media is drawn from (its height for a portrait media): its finest
// blocks are one copy px. The bigger, the finer the blocks can get, and the more work per frame
const COPY_SIZE = 256;
// Size of a tile, in copy px. Its blocks are 1, 2, 4, 8 or 16 copy px: they divide it, so the
// blocks of neighbouring tiles line up
const TILE = 16;
// Under this block size, in screen px, a tile is sharp
const SHARP_UNDER = 1.5;
// How much each tile's blocks differ from the size asked, at random. 0.6 = from 40% to 160% of it.
// 0 = every tile the same, the whole media resolves at once
const SPREAD = 0.6;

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

/** The duration and ease of a turn to color (`isColor`) or to grey. `isAnimated` false: right away */
const getColorTiming = (isColor, isAnimated) => ({
  duration: isAnimated ? (isColor ? MEDIA_COLOR_IN_DURATION : MEDIA_COLOR_OUT_DURATION) : 0,
  ease: isColor ? MEDIA_COLOR_IN_EASE : MEDIA_COLOR_OUT_EASE
});

/**
 * The block size of a media `distance` px from the action. `mix` resolves it: 1 pixelated, 0 sharp
 */
export const getPixelSize = (distance, mix) => {
  const share = easePixel(gsap.utils.clamp(0, 1, distance / (window.innerHeight * MEDIA_PIXEL_RANGE)));
  return mix * gsap.utils.interpolate(MEDIA_PIXEL_MIN, MEDIA_PIXEL_MAX, share);
};

/**
 * Adds a color switch to a timeline, at its "switch" label: `targets[active]` to color, the others
 * to grey (see getColorTiming). `getVars` gives the end state of each side
 *
 * @example
 * addColorSwitch(timeline, mixes, active, true, (isColor) => ({ value: isColor ? 0 : 1 }));
 */
export function addColorSwitch(timeline, targets, active, isAnimated, getVars) {
  [false, true].forEach((isColor) => {
    timeline.to(
      targets.filter((_, targetIndex) => (targetIndex === active) === isColor),
      { ...getVars(isColor), ...getColorTiming(isColor, isAnimated) },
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

const isReady = (source) =>
  source instanceof HTMLVideoElement
    ? source.readyState >= 2 && source.videoWidth > 0
    : !!source && source.complete && source.naturalWidth > 0;

/**
 * The copy and its halves, one per block size (1, 2, 4... copy px, up to TILE), or none while the
 * source isn't loaded
 */
const copySource = (pixel) => {
  const { source, item } = pixel;
  if (!isReady(source) || !source || !item.offsetHeight) return [];

  const sourceWidth = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const sourceHeight = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;

  // Cropped like object-cover in the media's box
  const boxRatio = item.offsetWidth / item.offsetHeight;
  let cropWidth = sourceWidth;
  let cropHeight = sourceHeight;
  if (sourceWidth / sourceHeight > boxRatio) cropWidth = sourceHeight * boxRatio;
  else cropHeight = sourceWidth / boxRatio;

  const copyWidth = Math.round(boxRatio >= 1 ? COPY_SIZE : COPY_SIZE * boxRatio);
  const copyHeight = Math.round(copyWidth / boxRatio);

  // Halved step by step from the source, a single big step would skip pixels
  let from = source;
  let x = (sourceWidth - cropWidth) / 2;
  let y = (sourceHeight - cropHeight) / 2;
  let width = cropWidth;
  let height = cropHeight;
  while (width / 2 > copyWidth) {
    const half = createCanvas(width / 2, height / 2);
    half.getContext('2d').drawImage(from, x, y, width, height, 0, 0, half.width, half.height);
    from = half;
    [x, y, width, height] = [0, 0, half.width, half.height];
  }

  const levels = [createCanvas(copyWidth, copyHeight)];
  levels[0].getContext('2d').drawImage(from, x, y, width, height, 0, 0, copyWidth, copyHeight);
  // Each level's px is a block twice the previous one's. Rounded up: the last row and column of
  // blocks cover the copy's edge
  while (2 ** levels.length <= TILE) {
    const previous = levels[levels.length - 1];
    const half = createCanvas(Math.ceil(previous.width / 2), Math.ceil(previous.height / 2));
    const halfContext = half.getContext('2d');
    halfContext.imageSmoothingQuality = 'high';
    halfContext.drawImage(previous, 0, 0, half.width * 2, half.height * 2, 0, 0, half.width, half.height);
    levels.push(half);
  }

  return levels;
};

/**
 * `alphaThreshold` (0 to 255): for drawings on transparency, like line icons. Each block is either
 * fully on or off, at whether its average opacity is above it: averaged, thin lines on nothing
 * turn into a soft grey glow rather than pixels
 * `cursor` false: the cursor leaves them sharp, only `draw` pixelates them
 *
 * @example
 * const pixels = createPixels(mediaItems);
 * const iconPixels = createPixels(icons, { alphaThreshold: 80 });
 * const coverPixels = createPixels(covers, { cursor: false });
 */
export function createPixels(mediaItems, { alphaThreshold = 0, cursor = true } = {}) {
  const pixels = mediaItems.map((item) => {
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
      levels: [],
      columns: 0,
      // Per tile: its heat, its random share of SPREAD, and the level drawn on the canvas (0
      // sharp, the level + 1, 255 not drawn yet)
      heat: new Float32Array(0),
      randoms: new Float32Array(0),
      drawn: new Uint8Array(0),
      // The last size asked for and the media's width on screen, both in screen px
      size: 0,
      width: 0,
      isShown: false,
      isWarm: false,
      // The cursor's last point over the media, `null` when it's away
      previous: null
    };
  });

  const show = (pixel, isShown) => {
    if (pixel.isShown === isShown) return;
    pixel.isShown = isShown;
    // Shown as its media is: `inherit`, not `visible`, which would show it over a hidden media (a
    // trial's other media, stacked under the one shown)
    pixel.canvas.style.visibility = isShown ? 'inherit' : 'hidden';
  };

  /** Copies the media if it isn't yet. false while it isn't loaded */
  const prepare = (pixel) => {
    if (pixel.levels.length) return true;
    pixel.levels = copySource(pixel);
    const [copy] = pixel.levels;
    if (!copy) return false;
    if (alphaThreshold) {
      pixel.levels.forEach((level) => {
        const levelContext = level.getContext('2d');
        const image = levelContext.getImageData(0, 0, level.width, level.height);
        for (let alpha = 3; alpha < image.data.length; alpha += 4) {
          image.data[alpha] = image.data[alpha] > alphaThreshold ? 255 : 0;
        }
        levelContext.putImageData(image, 0, 0);
      });
    }

    // Resizing clears the canvas: every tile is drawn again
    pixel.canvas.width = copy.width;
    pixel.canvas.height = copy.height;
    pixel.columns = Math.ceil(copy.width / TILE);
    const tileCount = pixel.columns * Math.ceil(copy.height / TILE);
    if (pixel.heat.length !== tileCount) {
      pixel.heat = new Float32Array(tileCount);
      pixel.randoms = Float32Array.from({ length: tileCount }, Math.random);
      pixel.drawn = new Uint8Array(tileCount);
    }
    pixel.drawn.fill(255);
    return true;
  };

  /** Draws the tiles whose blocks changed since the last time */
  const render = (pixel) => {
    if (!pixel.width || !prepare(pixel)) return show(pixel, false);
    const { levels, columns, heat, randoms, drawn, context, size } = pixel;
    const [copy] = levels;
    // Screen px per copy px
    const scale = pixel.width / copy.width;
    context.imageSmoothingEnabled = false;

    let isPixelated = false;
    heat.forEach((tileHeat, index) => {
      const block = Math.max(size * (1 + SPREAD * (randoms[index] * 2 - 1)), tileHeat * HOVER_PIXEL);
      // The biggest block size that fits, in copy px, as a level
      const level =
        block < SHARP_UNDER ? -1 : gsap.utils.clamp(0, levels.length - 1, Math.floor(Math.log2(block / scale)));
      if (level >= 0) isPixelated = true;
      if (drawn[index] === level + 1) return;
      drawn[index] = level + 1;

      const x = (index % columns) * TILE;
      const y = Math.floor(index / columns) * TILE;
      const width = Math.min(TILE, copy.width - x);
      const height = Math.min(TILE, copy.height - y);
      context.clearRect(x, y, width, height);
      if (level < 0) return;
      // The tile's part of its level, each px stretched to a block
      const blockSize = 2 ** level;
      context.drawImage(levels[level], x / blockSize, y / blockSize, width / blockSize, height / blockSize, x, y, width, height);
    });
    show(pixel, isPixelated);
  };

  /**
   * Draws a media in blocks of about `size` px (see SPREAD), for its `width` on screen. Under
   * SHARP_UNDER it's sharp: the media itself shows. `force`: copy it again first
   */
  const draw = (itemIndex, size, width, force = false) => {
    const pixel = pixels[itemIndex];
    pixel.size = size;
    pixel.width = width;
    if (force) pixel.levels = [];
    // Sharp and staying so: nothing to draw
    if (!pixel.isShown && !pixel.isWarm && size * (1 + SPREAD) < SHARP_UNDER) return;
    render(pixel);
  };

  // Cools the heated media and draws them, every frame until they're all cold
  let frame = 0;
  let lastTime = 0;
  const tick = (time) => {
    const elapsed = lastTime ? Math.min((time - lastTime) / 1000, 0.1) : 0;
    lastTime = time;
    pixels.forEach((pixel) => {
      if (!pixel.isWarm) return;
      pixel.isWarm = false;
      pixel.heat.forEach((tileHeat, index) => {
        if (!tileHeat) return;
        const cooled = tileHeat - COOLING * elapsed;
        pixel.heat[index] = cooled > MIN_HEAT ? cooled : 0;
        if (pixel.heat[index]) pixel.isWarm = true;
      });
      // A playing video: its frame changed
      if (pixel.source instanceof HTMLVideoElement && !pixel.source.paused) pixel.levels = [];
      render(pixel);
    });
    if (pixels.some((pixel) => pixel.isWarm)) {
      frame = requestAnimationFrame(tick);
    } else {
      frame = 0;
      lastTime = 0;
    }
  };

  // Heats the tiles around the cursor, along its whole path since the last event: a quick move
  // leaves no gaps. The faster, the hotter. Listened on the page: the media are under buttons and
  // other elements
  const onPointerMove = (event) => {
    pixels.forEach((pixel) => {
      const box = pixel.item.getBoundingClientRect();
      const point = { x: event.clientX - box.left, y: event.clientY - box.top };
      if (point.x < 0 || point.y < 0 || point.x > box.width || point.y > box.height || !prepare(pixel)) {
        pixel.previous = null;
        return;
      }
      const from = pixel.previous ?? point;
      pixel.previous = point;

      const distance = Math.hypot(point.x - from.x, point.y - from.y);
      const strength = gsap.utils.clamp(SLOW_HEAT, 1, distance / FAST);
      // In copy px from here
      const toCopy = pixel.levels[0].width / box.width;
      const radius = HOVER_RADIUS * toCopy;
      const { heat, columns } = pixel;
      const rows = heat.length / columns;
      const steps = Math.max(1, Math.ceil(distance / 8));

      for (let step = 1; step <= steps; step++) {
        const x = gsap.utils.interpolate(from.x, point.x, step / steps) * toCopy;
        const y = gsap.utils.interpolate(from.y, point.y, step / steps) * toCopy;
        const firstColumn = Math.max(0, Math.floor((x - radius) / TILE));
        const lastColumn = Math.min(columns - 1, Math.floor((x + radius) / TILE));
        const firstRow = Math.max(0, Math.floor((y - radius) / TILE));
        const lastRow = Math.min(rows - 1, Math.floor((y + radius) / TILE));
        for (let row = firstRow; row <= lastRow; row++) {
          for (let column = firstColumn; column <= lastColumn; column++) {
            const tileDistance = Math.hypot((column + 0.5) * TILE - x, (row + 0.5) * TILE - y);
            if (tileDistance >= radius) continue;
            const index = row * columns + column;
            // Squared: a wide hot core that drops off at the edge, rather than a cone
            heat[index] = Math.max(heat[index], strength * (1 - (tileDistance / radius) ** 2));
          }
        }
      }
      pixel.isWarm = true;
    });
    if (!frame && pixels.some((pixel) => pixel.isWarm)) frame = requestAnimationFrame(tick);
  };
  const hasCursor = cursor && matchMedia('(hover: hover) and (pointer: fine)').matches && !prefersReducedMotion();
  if (hasCursor) window.addEventListener('pointermove', onPointerMove, { passive: true });

  // A new image or video frame: copy it again
  const listeners = pixels.map((pixel) => {
    const redraw = () => {
      pixel.levels = [];
      render(pixel);
    };
    const events = pixel.source instanceof HTMLVideoElement ? ['loadeddata', 'pause', 'seeked'] : ['load'];
    events.forEach((event) => pixel.source?.addEventListener(event, redraw));
    return () => events.forEach((event) => pixel.source?.removeEventListener(event, redraw));
  });

  /** After a resize, the boxes changed: copy every media again on the next draw */
  const reset = () =>
    pixels.forEach((pixel) => {
      pixel.levels = [];
    });

  /** Removes the canvases and listeners, the media show as they are */
  const destroy = () => {
    if (hasCursor) window.removeEventListener('pointermove', onPointerMove);
    cancelAnimationFrame(frame);
    frame = 0;
    listeners.forEach((removeListeners) => removeListeners());
    pixels.forEach((pixel) => pixel.canvas.remove());
  };

  return { draw, reset, destroy };
}
