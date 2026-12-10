/**
 * Desktop: the Work media column drawn as a roll of tape (three.js). The media stay laid out in
 * the page (WorkMedia, sized and moved by desktop.js) but invisible: they keep the layout and the
 * pixel canvases. Each one is redrawn on a plane at its place. Under the active line the tape
 * winds into a spiral roll (the upcoming media, in pixels); over it the passed media bend back a
 * quarter turn, go straight away from the screen and break into pixels.
 * Used by desktop.js and Trials/scripts/tape.js. Grey and pixels are drawn in the shader
 * (lib/mediaPlane): the grey from `getGray`, the pixels from each media's canvas (lib/pixels).
 */
import {
  DoubleSide,
  LinearSRGBColorSpace,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer
} from 'three';
import gsap from 'gsap';
import { BREAK_GLSL, createBreakUniforms, createMediaPlane, getThemeColor, MEDIA_GLSL } from '@/lib/mediaPlane';

const { interpolate } = gsap.utils;

// ─── Rolls ────────────────────────────────────────────────────────────────────────────────────
// Radius of the roll and of the bend at the top, a share of the column's height. Smaller = tighter
const ROLL_RADIUS = 1;
// Flat tape above and below the active line before it bends, in column widths. Negative above:
// the top bend starts under the line
const FLAT_ABOVE = -0.2;
const FLAT_BELOW = 0.2;
// Both bends break the media into pixels, like the hero's name (lib/pixelText): passed media
// break apart at the top, upcoming ones come together off the roll at the bottom. Distance past
// the bend's start where a media is fully gone, in roll radii (a quarter turn is 1.57). Lower = sooner
const PIXEL_OUT = 0.8;
// Share of that distance (0 to 1) the media stay sharp before they start breaking
const PIXEL_START = 0.15;
// The tape's thickness in px: the turns of a roll sit this far apart
const THICKNESS = 1;

// ─── Camera ───────────────────────────────────────────────────────────────────────────────────
// Field of view, in degrees: the higher, the more the rolls recede in perspective. The flat tape
// stays at its page size whatever the value
const FOV = 95;
// Camera clipping planes, in px from the camera
const CAMERA_NEAR = 1;
const CAMERA_FAR = 10000;

// ─── Rendering ────────────────────────────────────────────────────────────────────────────────
// Highest device pixel ratio rendered: caps the canvas resolution on dense screens
const MAX_PIXEL_RATIO = 2;
// Rows of vertices along the tape and along each media plane: more = smoother bends
const TAPE_SEGMENTS = 1024;
const MEDIA_SEGMENTS = 64;
// Rows each media is cut into to find which one is under the cursor (getMediaAt)
const HIT_TEST_ROWS = 32;

// ─── Tape ─────────────────────────────────────────────────────────────────────────────────────
// Its color and the lines' (CSS variables of styles/colors.css)
const TAPE_COLOR = '--color-light';
const LINE_COLOR = '--color-light';
// Opacity of the tape over the paper (its side lines are opaque). 0 = no tape, only the media
const TAPE_OPACITY = 0;
// Width of the lines, in px: down the tape's sides and around each media. 0 = none
const LINE_WIDTH = 0;
// How far the media sit off the tape, in px
const MEDIA_LIFT = 0.9;

// ─── Light (on the rolls only, the flat tape is as in the page) ───────────────────────────────
// Brightness where the tape faces away (0 black, 1 no shading)
const SHADE_DARKEST = 0.62;
// The glossy streak: its strength (0 = none), how far around the roll it sits (radians from the
// front) and how thin it is (higher = thinner)
const GLOSS_STRENGTH = 0.18;
const GLOSS_ANGLE = 0.45;
const GLOSS_SHARPNESS = 40;

// A media counts as gone (not clickable) once this share of its tiles has broken away
const BROKEN_SHARE = 0.5;

const vertexShader = /* glsl */ `
  uniform vec4 uRect;      // x, y, width, height of the plane laid flat, in canvas px, y down
  uniform vec2 uCanvas;
  uniform float uRollY;    // where the tape leaves the bottom roll, in canvas px
  uniform float uTopY;     // where it goes onto the top one
  uniform float uRadius;   // the roll's outer radius
  uniform float uThickness;
  uniform float uLift;     // how far off the tape (the media sit on it)
  uniform float uPixelOut;   // length over which each side breaks into pixels
  uniform float uPixelStart; // share of it before it starts
  uniform float uShadeDarkest;
  uniform vec3 uGloss;     // strength, angle, sharpness
  varying vec2 vUv;
  varying float vShade;
  varying float vCut;
  varying float vFade;
  varying float vOut;
  varying float vMediaOut;
  varying float vMediaSide;

  // How broken at 'length' past where the tape starts bending (below or above), 0 to 1
  float getOut(float length) {
    return clamp((length / uPixelOut - uPixelStart) / (1.0 - uPixelStart), 0.0, 1.0);
  }

  void main() {
    vUv = uv;
    vFade = 1.0;
    vOut = 0.0;
    // At the media's center, along the tape: the whole media breaks by it (lib/mediaPlane)
    float centerY = uRect.y + uRect.w * 0.5;
    vMediaOut = max(getOut(centerY - uRollY), getOut(uTopY - centerY));
    // From its top on the top bend, from its bottom on the roll: whichever it's closer to
    vMediaSide = uTopY - centerY > centerY - uRollY ? 1.0 : -1.0;
    float x = uRect.x + uv.x * uRect.z;
    float y = uRect.y + (1.0 - uv.y) * uRect.w;
    float z = uLift;
    vShade = 1.0;
    vCut = 0.0;

    // Under the flat part: wound on a spiral, its radius shrinking by the thickness every turn.
    // The angle is solved from the length wound (the arc length of the spiral)
    float below = y - uRollY;
    // Over it: bent back a quarter turn, then straight away from the screen
    float above = uTopY - y;
    float angle = -1.0;
    if (below > 0.0) {
      // Radius lost per radian of turn
      float spiralStep = uThickness / 6.2831853;
      float rest = uRadius * uRadius - 2.0 * spiralStep * below;
      // Longer than the tape on the roll: not drawn
      if (rest < 0.0) vCut = 1.0;
      angle = (uRadius - sqrt(max(rest, 0.0))) / spiralStep;
      float radius = uRadius - spiralStep * angle + uLift;
      y = uRollY + radius * sin(angle);
      z = -uRadius + radius * cos(angle);
      vOut = getOut(below);
    } else if (above > 0.0) {
      float quarter = uRadius * 1.5707963;
      angle = min(above, quarter) / uRadius;
      float radius = uRadius + uLift;
      y = uTopY - radius * sin(angle);
      z = -uRadius + radius * cos(angle) - max(0.0, above - quarter);
      vOut = getOut(above);
      vFade = 1.0 - vOut;
    }
    if (angle >= 0.0) {
      // Darker as it turns away, a glossy streak just past the front
      vShade = mix(uShadeDarkest, 1.0, max(0.0, cos(angle)))
        + uGloss.x * pow(max(0.0, cos(angle - uGloss.y)), uGloss.z);
    }

    gl_Position = projectionMatrix * modelViewMatrix * vec4(x - uCanvas.x * 0.5, uCanvas.y * 0.5 - y, z, 1.0);
  }
`;

const tapeFragmentShader = /* glsl */ `
  uniform vec4 uRect;
  uniform vec3 uTape;
  uniform vec3 uLine;
  uniform float uOpacity;
  uniform float uLineWidth;
  varying vec2 vUv;
  varying float vShade;
  varying float vCut;
  varying float vFade;

  void main() {
    if (vCut > 0.0 || vFade <= 0.0) discard;
    // A line down each side
    float x = vUv.x * uRect.z;
    float edge = step(x, uLineWidth) + step(uRect.z - uLineWidth, x);
    gl_FragColor = vec4(uTape * vShade, mix(uOpacity, 1.0, min(edge, 1.0)) * vFade);
  }
`;

const mediaFragmentShader = /* glsl */ `
  ${MEDIA_GLSL}
  ${BREAK_GLSL}
  varying vec2 vUv;
  varying float vShade;
  varying float vCut;
  varying float vMediaOut;
  varying float vMediaSide;

  void main() {
    prepareMedia(vUv);
    if (vCut > 0.0) discard;
    // Bent back at the top: breaks into pixels
    float heat;
    vec4 broken = breakMedia(vUv, vMediaOut, vMediaSide, heat);
    if (broken.a <= 0.0) discard;
    // Outlined, not once it breaks
    vec3 color = mix(toGray(broken.rgb, uGray), uLine, getBorder(vUv) * step(heat, 0.0));
    gl_FragColor = vec4(color * vShade, broken.a);
  }
`;

/**
 * @param list the media list ([data-work-media]), in its column, in the sticky frame
 * @param items its media ([data-work-media-item]), each with its pixel canvas (lib/pixels)
 * @param getGray the grey of media `i` this frame: 1 grey, 0 color
 * @param options `frame`: what the canvas covers (the Work frame by default). `flatAbove` and
 *   `flatBelow`: the flat tape around the active line, in column widths (FLAT_ABOVE, FLAT_BELOW).
 *   `pixelOut`: how far past the bends the media are gone, in radii (PIXEL_OUT)
 * @returns null without WebGL: the media then show as they are
 */
export function createTape(
  list,
  items,
  getGray,
  { frame: frameOption, flatAbove = FLAT_ABOVE, flatBelow = FLAT_BELOW, pixelOut = PIXEL_OUT } = {}
) {
  const column = list.parentElement;
  const frame = frameOption ?? column.closest('[data-work-frame]');

  let renderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    return null;
  }
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  renderer.sortObjects = false;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'absolute', left: '0', width: '100%', pointerEvents: 'none' });
  column.append(canvas);
  list.style.opacity = '0';

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, CAMERA_NEAR, CAMERA_FAR);

  // Uniforms shared by every plane (the same objects: updating one updates all)
  const sharedUniforms = {
    uCanvas: { value: new Vector2(1, 1) },
    uRollY: { value: 0 },
    uTopY: { value: 0 },
    uRadius: { value: 1 },
    uThickness: { value: THICKNESS },
    uPixelOut: { value: 1 },
    uPixelStart: { value: PIXEL_START },
    uShadeDarkest: { value: SHADE_DARKEST },
    uGloss: { value: new Vector3(GLOSS_STRENGTH, GLOSS_ANGLE, GLOSS_SHARPNESS) },
    uTape: { value: getThemeColor(TAPE_COLOR) },
    uPlaceholder: { value: getThemeColor(TAPE_COLOR) },
    uLine: { value: getThemeColor(LINE_COLOR) },
    uLineWidth: { value: LINE_WIDTH }
  };

  const tape = new Mesh(
    new PlaneGeometry(1, 1, 1, TAPE_SEGMENTS),
    new ShaderMaterial({
      vertexShader,
      fragmentShader: tapeFragmentShader,
      uniforms: {
        ...sharedUniforms,
        uRect: { value: new Vector4() },
        uLift: { value: 0 },
        uOpacity: { value: TAPE_OPACITY }
      },
      transparent: true,
      side: DoubleSide
    })
  );
  tape.visible = TAPE_OPACITY > 0;
  scene.add(tape);

  const mediaGeometry = new PlaneGeometry(1, 1, 1, MEDIA_SEGMENTS);
  const medias = items.map((item, index) => {
    // An image is drawn at the column's width: the biggest it gets
    const plane = createMediaPlane(item, () => list.clientWidth * renderer.getPixelRatio());
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader: mediaFragmentShader,
      uniforms: {
        ...sharedUniforms,
        ...plane.uniforms,
        ...createBreakUniforms(index),
        uLift: { value: MEDIA_LIFT }
      },
      // Its pixels fade out at the top
      transparent: true,
      side: DoubleSide
    });
    scene.add(new Mesh(mediaGeometry, material));
    // Clicked where it's drawn (see getMediaAt), not where it's laid out
    item.style.pointerEvents = 'none';
    return { ...plane, material };
  });

  /** After a resize: the canvas covers the frame, the images are drawn again at the new width */
  const resize = () => {
    const width = column.clientWidth;
    const height = frame.clientHeight;
    // The column's distance below the frame's top, from the offsets rather than the boxes (the
    // intro animation moves the boxes)
    let columnOffsetTop = 0;
    for (let element = column; element && element !== frame; element = element.offsetParent) {
      columnOffsetTop += element.offsetTop;
    }
    canvas.style.top = `${-columnOffsetTop}px`;
    canvas.style.height = `${height}px`;
    renderer.setSize(width, height, false);
    sharedUniforms.uCanvas.value.set(width, height);
    camera.aspect = width / height;
    camera.position.z = height / 2 / Math.tan((FOV * Math.PI) / 360);
    camera.updateProjectionMatrix();
    medias.forEach((media) => media.rasterize?.());
  };

  /** Writes a page box into a `uRect` uniform, relative to the canvas's top-left corner */
  const setRect = (rect, box, canvasTop, canvasLeft) =>
    rect.set(box.left - canvasLeft, box.top - canvasTop, box.width, box.height);

  /**
   * Draws the tape. `activeLineY` and `columnHeight` in the column's px: the tape stays flat from
   * `flatAbove` over the line to `flatBelow` under it, within the column's top and its height
   */
  const draw = (activeLineY, columnHeight) => {
    const { top: canvasTop, left: canvasLeft } = canvas.getBoundingClientRect();
    const columnTop = column.getBoundingClientRect().top - canvasTop;
    const columnWidth = list.clientWidth;
    sharedUniforms.uRadius.value = ROLL_RADIUS * columnHeight;
    sharedUniforms.uPixelOut.value = pixelOut * sharedUniforms.uRadius.value;
    sharedUniforms.uRollY.value = columnTop + Math.min(activeLineY + flatBelow * columnWidth, columnHeight);
    sharedUniforms.uTopY.value = columnTop + Math.max(activeLineY - flatAbove * columnWidth, 0);
    setRect(tape.material.uniforms.uRect.value, list.getBoundingClientRect(), canvasTop, canvasLeft);

    medias.forEach((media, mediaIndex) => {
      const box = media.item.getBoundingClientRect();
      setRect(media.uniforms.uRect.value, box, canvasTop, canvasLeft);
      media.uniforms.uGray.value = getGray(mediaIndex);

      const isOnScreen = box.bottom > canvasTop && box.top < canvasTop + frame.clientHeight;
      media.update(box, isOnScreen);
    });

    renderer.render(scene, camera);
  };

  // ------ CLICKS ----------------------------------------------------
  // The media are drawn bent, away from where they're laid out: the click goes to the one drawn
  // under the cursor. Each is cut in rows, bent like in the vertex shader, and put in perspective

  // Where a point `y` px down the flat tape is drawn (y, and z toward the screen), or null where
  // it can't be seen: the back of the roll, or broken into pixels at the top
  const bend = (y) => {
    const radius = sharedUniforms.uRadius.value;
    const below = y - sharedUniforms.uRollY.value;
    const above = sharedUniforms.uTopY.value - y;
    // Same progress as getOut() in the vertex shader, gone past BROKEN_SHARE
    const isBroken = (length) =>
      (length / sharedUniforms.uPixelOut.value - PIXEL_START) / (1 - PIXEL_START) > BROKEN_SHARE;
    if (below > 0) {
      if (isBroken(below)) return null;
      const spiralStep = THICKNESS / (2 * Math.PI);
      const angle = (radius - Math.sqrt(Math.max(0, radius ** 2 - 2 * spiralStep * below))) / spiralStep;
      // Past a quarter turn: on the back of the roll
      if (angle > Math.PI / 2) return null;
      const turn = radius - spiralStep * angle;
      return { y: sharedUniforms.uRollY.value + turn * Math.sin(angle), z: -radius + turn * Math.cos(angle) };
    }
    if (above > 0) {
      if (isBroken(above)) return null;
      const quarter = (radius * Math.PI) / 2;
      const angle = Math.min(above, quarter) / radius;
      return {
        y: sharedUniforms.uTopY.value - radius * Math.sin(angle),
        z: -radius + radius * Math.cos(angle) - Math.max(0, above - quarter)
      };
    }
    return { y, z: 0 };
  };

  // The media drawn at this point of the screen, the closest one if they overlap
  const getMediaAt = (clientX, clientY) => {
    const { top, left } = canvas.getBoundingClientRect();
    const [width, height] = [sharedUniforms.uCanvas.value.x, sharedUniforms.uCanvas.value.y];
    const x = clientX - left;
    const y = clientY - top;
    // The screen point of a point of the tape
    const toScreen = (pointX, point) => {
      const scale = camera.position.z / (camera.position.z - point.z);
      return { x: width / 2 + (pointX - width / 2) * scale, y: height / 2 + (point.y - height / 2) * scale };
    };

    let hit = null;
    medias.forEach((media) => {
      const rect = media.material.uniforms.uRect.value;
      let previous = null;
      for (let row = 0; row <= HIT_TEST_ROWS; row++) {
        const point = bend(rect.y + (rect.w * row) / HIT_TEST_ROWS);
        const current = point && {
          z: point.z,
          left: toScreen(rect.x, point),
          right: toScreen(rect.x + rect.z, point)
        };
        if (current && previous && (!hit || current.z > hit.z)) {
          // How far the cursor is between the two rows on screen, 0 to 1
          const share = (y - previous.left.y) / (current.left.y - previous.left.y);
          if (share >= 0 && share <= 1) {
            const lineLeft = interpolate(previous.left.x, current.left.x, share);
            const lineRight = interpolate(previous.right.x, current.right.x, share);
            if (x >= lineLeft && x <= lineRight) hit = { media, z: current.z };
          }
        }
        previous = current;
      }
    });
    return hit?.media;
  };

  // On the frame: the media at the top are drawn over the labels
  const clicks = new AbortController();
  frame.addEventListener(
    'click',
    (event) => getMediaAt(event.clientX, event.clientY)?.item.querySelector('[data-media-view]')?.click(),
    { signal: clicks.signal }
  );
  frame.addEventListener(
    'pointermove',
    (event) => {
      frame.style.cursor = getMediaAt(event.clientX, event.clientY) ? 'zoom-in' : '';
    },
    { signal: clicks.signal }
  );

  const destroy = () => {
    clicks.abort();
    frame.style.cursor = '';
    medias.forEach((media) => {
      media.dispose();
      media.material.dispose();
      media.item.style.pointerEvents = '';
    });
    mediaGeometry.dispose();
    tape.geometry.dispose();
    tape.material.dispose();
    renderer.dispose();
    canvas.remove();
    list.style.opacity = '';
  };

  return { resize, draw, destroy };
}
