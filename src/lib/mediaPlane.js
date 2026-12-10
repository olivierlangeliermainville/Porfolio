/**
 * A page media redrawn in WebGL (three.js): the media stays laid out in the page, invisible, so it
 * keeps the layout, the clicks and its pixel canvas (lib/pixels), which is drawn over it here.
 * createMediaPlane and MEDIA_GLSL are used by the Work tape (Home/Work/scripts/tape.js);
 * BREAK_GLSL and createBreakUniforms by the Work tape and the Capabilities canvas
 * (Home/Capabilities/scripts/canvas.js). Depends on three and lib/pixelText (its values).
 *
 * MEDIA_GLSL: add the plane's uniforms to a ShaderMaterial along with it. It gives the fragment
 * shader `sampleMedia(uv)` (the media and its pixels), `toGray(color, amount)` and `getBorder(uv)`.
 * The shader's main() calls `prepareMedia(vUv)` first, before any `discard` or branch. The material
 * also needs `uPlaceholder` (shown until it loads), `uLine` and `uLineWidth` (its outline).
 *
 * BREAK_GLSL, added after it, breaks a media into pixels like the hero's name, in blob-shaped
 * clouds like its idle wave, with the uniforms of `createBreakUniforms(seed)`:
 * `breakMedia(uv, amount, side, heat)`, `amount` from 0 (sharp) to 1 (gone), the same over the whole
 * media (taken at its center), `side` 1 when the break comes from its top, -1 from its bottom.
 *
 * @example
 * const plane = createMediaPlane(item, () => column.clientWidth * renderer.getPixelRatio());
 * new ShaderMaterial({ fragmentShader: MEDIA_GLSL + '...', uniforms: { ...plane.uniforms, ... } });
 * plane.update(box, isOnScreen); // every frame, `box` its getBoundingClientRect()
 */
import {
  CanvasTexture,
  Color,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  NearestFilter,
  Vector2,
  Vector4,
  VideoTexture
} from 'three';
import { BLOCKS, HIDDEN, MIN_HEAT, NOISE_FROM, NOISE_TO, TILE } from '@/lib/pixelText';

// ─── Break (BREAK_GLSL) ───────────────────────────────────────────────────────────────────────
// Share of a tile's order left to chance, the rest follows the noise's blobs. 0 = smooth blobs,
// 1 = scattered tiles only
const BREAK_GRAIN = 0.25;
// Blobs across each media's width, whatever its size: each media gets its own few clouds
const BREAK_BLOBS = 2.5;
// How far each media's break can run ahead of the others', at random, a share of the whole way.
// 0 = neighbouring media break together, as one band
const BREAK_LAG = 0.45;
// How much the tiles follow the media's edge the break comes from (its top over the middle of the
// screen, its bottom under it) rather than the blobs alone: 0 scattered all over it, 1 a clean
// sweep from that edge. Between, the blobs drift from that edge across the media
const BREAK_DIRECTION = 0.5;
// How far apart the first and last tiles of a media go, in heat (the hero's reveal: 0.6). Higher =
// the media thins out over a longer way, more scattered
const BREAK_SPREAD = 1.4;

// ─── Textures ─────────────────────────────────────────────────────────────────────────────────
// Anisotropic filtering of the media: sharper where they're squeezed (bent, in perspective). The
// GPU caps it
const ANISOTROPY = 8;
// A video's readyState once it has its current frame (HAVE_CURRENT_DATA)
const HAS_FRAME = 2;

export const MEDIA_GLSL = /* glsl */ `
  uniform vec4 uRect;      // x, y, width, height of the media laid flat, in canvas px, y down
  uniform sampler2D uMap;
  uniform vec4 uCrop;      // scale and offset of the uv, for the object-cover crop of a video
  uniform float uHasMap;
  uniform sampler2D uPixels;
  uniform float uHasPixels;
  uniform float uGray;
  uniform vec3 uPlaceholder;
  uniform vec3 uLine;
  uniform float uLineWidth;

  // How fast the uv changes from one screen px to the next, for the mipmap level: measured once on
  // the plane's smooth uv. Measured where it's sampled, it would jump at the pixel blocks' edges
  // (and be undefined in a branch) and pick the smallest mipmap there: thin lines
  vec2 mediaDx;
  vec2 mediaDy;
  void prepareMedia(vec2 uv) {
    mediaDx = dFdx(uv);
    mediaDy = dFdy(uv);
  }

  // The media and its pixels over it
  vec3 sampleMedia(vec2 uv) {
    vec3 color = uHasMap > 0.5
      ? textureGrad(uMap, uv * uCrop.xy + uCrop.zw, mediaDx * uCrop.xy, mediaDy * uCrop.xy).rgb
      : uPlaceholder;
    if (uHasPixels > 0.5) {
      vec4 pixels = texture2D(uPixels, uv);
      color = mix(color, pixels.rgb, pixels.a);
    }
    return color;
  }

  // The average of a 'block' px square around uv: read from the mipmap of that size
  vec3 sampleMediaBlock(vec2 uv, float block) {
    vec2 dx = vec2(block / uRect.z, 0.0) * uCrop.xy;
    vec2 dy = vec2(0.0, block / uRect.w) * uCrop.xy;
    vec3 color = uHasMap > 0.5 ? textureGrad(uMap, uv * uCrop.xy + uCrop.zw, dx, dy).rgb : uPlaceholder;
    if (uHasPixels > 0.5) {
      vec4 pixels = texture2D(uPixels, uv);
      color = mix(color, pixels.rgb, pixels.a);
    }
    return color;
  }

  // Grey by 'amount': 0 in color, 1 grey
  vec3 toGray(vec3 color, float amount) {
    return mix(color, vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), amount);
  }

  // 1 on its outline, like in the page, so a white media stays visible
  float getBorder(vec2 uv) {
    vec2 px = uv * uRect.zw;
    return min(1.0, step(px.x, uLineWidth) + step(uRect.z - uLineWidth, px.x)
      + step(px.y, uLineWidth) + step(uRect.w - uLineWidth, px.y));
  }
`;

export const BREAK_GLSL = /* glsl */ `
  uniform float uTile;
  uniform vec4 uBlocks;
  uniform float uHidden;
  uniform float uSpread;
  uniform float uMinHeat;
  uniform float uSeed;     // per media: its tiles go in their own order
  uniform float uBlobs;     // blobs across the media's width
  uniform float uLag;       // how far its break runs ahead of the others', at random
  uniform float uDirection; // 0 the tiles go by the blobs alone, 1 in a sweep from the side's edge
  uniform vec2 uNoiseRange; // the noise under x: no blob, over y: full blob (like the hero's wave)
  uniform float uGrain;     // share of the order left to chance

  float breakRandom(vec2 point) {
    return fract(sin(dot(point, vec2(12.9898, 78.233)) + uSeed * 43.7585) * 43758.5453);
  }

  // Value noise, from 0 to 1, like the hero's (lib/pixelText): the grid's random values, eased
  // between the 4 around the point
  float breakNoise(vec2 point) {
    vec2 cell = floor(point);
    vec2 inCell = point - cell;
    vec2 eased = inCell * inCell * (3.0 - 2.0 * inCell);
    float top = mix(breakRandom(cell), breakRandom(cell + vec2(1.0, 0.0)), eased.x);
    float bottom = mix(breakRandom(cell + vec2(0.0, 1.0)), breakRandom(cell + vec2(1.0, 1.0)), eased.x);
    return mix(top, bottom, eased.y);
  }

  // The media broken by 'amount', its alpha in a (1 shown, 0 gone): the hero's name coming in
  // (lib/pixelText), played by the amount instead of time.
  // Each tile's 'heat' goes from under 0 at amount 0 to over uHidden at 1, some tiles ahead of the
  // others (uSpread): the ones inside the noise's blobs, with a bit of chance (uGrain), so the media
  // breaks in clouds like the hero's idle wave. From uMinHeat to 1 its blocks grow through the
  // sizes; from uHidden it's gone. The blocks sit on one grid across the media, each the average of
  // what it covers (read from the mipmap of its size)
  vec4 breakMedia(vec2 uv, float amount, float side, out float heat) {
    vec2 px = uv * uRect.zw;
    vec2 tile = floor(px / uTile);
    // Its own head start: the media fill and break each at their own moment
    amount = clamp(amount * (1.0 + uLag) - uLag * breakRandom(vec2(-7.0, -13.0)), 0.0, 1.0);
    float blob = smoothstep(uNoiseRange.x, uNoiseRange.y, breakNoise((tile + 0.5) * uTile * uBlobs / uRect.z));
    float order = mix(blob, breakRandom(tile), uGrain);
    // Ahead the closer to the edge the break comes from (uv.y 1 its top, 0 its bottom)
    float fromEdge = clamp((tile.y + 0.5) * uTile / uRect.w, 0.0, 1.0);
    order = mix(order, side > 0.0 ? fromEdge : 1.0 - fromEdge, uDirection);
    heat = amount * (uHidden + uSpread) - uSpread * (1.0 - order);
    if (heat >= uHidden) return vec4(0.0);
    if (heat < uMinHeat) {
      heat = 0.0;
      return vec4(sampleMedia(uv), 1.0);
    }
    // 0 to 1 split evenly between the 4 block sizes
    float level = min(3.0, floor(heat * 4.0));
    float block = level < 1.0 ? uBlocks.x : level < 2.0 ? uBlocks.y : level < 3.0 ? uBlocks.z : uBlocks.w;
    vec2 center = clamp((floor(px / block) + 0.5) * block / uRect.zw, 0.0, 1.0);
    return vec4(sampleMediaBlock(center, block), 1.0);
  }
`;

/** The uniforms of BREAK_GLSL, the hero name's values (lib/pixelText). `seed`: per media */
export const createBreakUniforms = (seed) => ({
  uTile: { value: TILE },
  uBlocks: { value: new Vector4(...BLOCKS) },
  uHidden: { value: HIDDEN },
  uSpread: { value: BREAK_SPREAD },
  uMinHeat: { value: MIN_HEAT },
  uSeed: { value: seed },
  uBlobs: { value: BREAK_BLOBS },
  uLag: { value: BREAK_LAG },
  uDirection: { value: BREAK_DIRECTION },
  uNoiseRange: { value: new Vector2(NOISE_FROM, NOISE_TO) },
  uGrain: { value: BREAK_GRAIN }
});

/**
 * A media's texture, smooth when drawn smaller than its size: mipmaps (each a half of the one
 * before, averaged) instead of skipping its pixels, which would alias and shimmer as it moves
 */
const smoothTexture = (texture) => {
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = ANISOTROPY;
  return texture;
};

/** A theme color (a CSS variable of styles/colors.css) as it is: the canvas shows it like the page */
export const getThemeColor = (name) =>
  new Color().setStyle(getComputedStyle(document.documentElement).getPropertyValue(name).trim(), LinearSRGBColorSpace);

/**
 * A media's uniforms for MEDIA_GLSL, kept in sync with the page media: `update()` every frame,
 * `rasterize()` when an image's box resizes, `dispose()` when done.
 *
 * @param item the media's box (an Image), with its pixel canvas (lib/pixels)
 * @param getWidth the width in px to draw an image at: the biggest it gets on screen
 */
export function createMediaPlane(item, getWidth) {
  const source = item.querySelector('img, video');
  const pixelCanvas = item.querySelector(':scope > canvas');
  const pixelTexture = pixelCanvas && new CanvasTexture(pixelCanvas);
  if (pixelTexture) {
    pixelTexture.magFilter = NearestFilter;
    pixelTexture.minFilter = NearestFilter;
    pixelTexture.generateMipmaps = false;
  }
  // The pixel canvas's last size, `width x height`: a new size needs a new texture
  let pixelCanvasSize = '';

  const uniforms = {
    uRect: { value: new Vector4() },
    uMap: { value: source instanceof HTMLVideoElement ? smoothTexture(new VideoTexture(source)) : null },
    uCrop: { value: new Vector4(1, 1, 0, 0) },
    uHasMap: { value: 0 },
    uPixels: { value: pixelTexture },
    uHasPixels: { value: 0 },
    uGray: { value: 0 }
  };

  // An image (an svg too) is drawn once on a canvas, cropped like its object-cover
  const rasterize = () => {
    if (!(source instanceof HTMLImageElement) || !source.complete || !source.naturalWidth) return;
    const boxRatio = item.offsetWidth / item.offsetHeight;
    const sourceRatio = source.naturalWidth / source.naturalHeight;
    const copy = document.createElement('canvas');
    copy.width = Math.max(1, Math.round(getWidth()));
    copy.height = Math.max(1, Math.round(copy.width / boxRatio));
    // Wider than the box: its sides are cut, otherwise its top and bottom
    const isWiderThanBox = sourceRatio > boxRatio;
    const cropWidth = isWiderThanBox ? source.naturalHeight * boxRatio : source.naturalWidth;
    const cropHeight = isWiderThanBox ? source.naturalHeight : source.naturalWidth / boxRatio;
    copy
      .getContext('2d')
      .drawImage(
        source,
        (source.naturalWidth - cropWidth) / 2,
        (source.naturalHeight - cropHeight) / 2,
        cropWidth,
        cropHeight,
        0,
        0,
        copy.width,
        copy.height
      );
    uniforms.uMap.value?.dispose();
    uniforms.uMap.value = smoothTexture(new CanvasTexture(copy));
    uniforms.uHasMap.value = 1;
  };
  source?.addEventListener('load', rasterize);

  // A video shows its first frame even paused: loaded enough for it, and sent again when its frame
  // changes without playing (three.js only follows the frames the page paints, and the page's
  // video is invisible)
  const videoEvents = ['loadeddata', 'seeked', 'pause'];
  const refreshFrame = () => {
    if (uniforms.uMap.value) uniforms.uMap.value.needsUpdate = true;
  };
  if (source instanceof HTMLVideoElement) {
    source.preload = 'auto';
    videoEvents.forEach((event) => source.addEventListener(event, refreshFrame));
    if (source.readyState >= HAS_FRAME) refreshFrame();
  }

  /** Follows the media this frame. `isOnScreen`: its pixels are sent again if they're shown */
  const update = (box, isOnScreen) => {
    const isPixelated = pixelCanvas?.style.visibility === 'visible';
    uniforms.uHasPixels.value = isPixelated ? 1 : 0;
    // Its blocks may have changed (the scroll, the cursor)
    if (isPixelated && isOnScreen) {
      // A canvas resized (lib/pixels copies the media again): its texture is made again
      const size = `${pixelCanvas.width}x${pixelCanvas.height}`;
      if (size !== pixelCanvasSize) {
        pixelCanvasSize = size;
        pixelTexture.dispose();
      }
      pixelTexture.needsUpdate = true;
    }

    // A video shows once it has a frame (the placeholder until then), cropped like object-cover
    if (source instanceof HTMLVideoElement) {
      uniforms.uHasMap.value = source.readyState >= HAS_FRAME ? 1 : 0;
      if (source.videoWidth) {
        const boxRatio = box.width / box.height;
        const sourceRatio = source.videoWidth / source.videoHeight;
        // The share of the video's width and height that shows, centered
        const scaleX = Math.min(1, boxRatio / sourceRatio);
        const scaleY = Math.min(1, sourceRatio / boxRatio);
        uniforms.uCrop.value.set(scaleX, scaleY, (1 - scaleX) / 2, (1 - scaleY) / 2);
      }
    }
  };

  const dispose = () => {
    source?.removeEventListener('load', rasterize);
    videoEvents.forEach((event) => source?.removeEventListener(event, refreshFrame));
    uniforms.uMap.value?.dispose();
    pixelTexture?.dispose();
  };

  return { item, uniforms, rasterize, update, dispose };
}
