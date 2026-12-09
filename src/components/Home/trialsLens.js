import { LinearSRGBColorSpace, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderer } from 'three';
import { BREAK_GLSL, createBreakUniforms, createMediaPlane, getThemeColor, MEDIA_GLSL } from '@/lib/mediaPlane';

/**
 * The trials' covers seen on a cylinder lying across the screen (three.js), like the Work tape:
 * the farther up or down from the middle of the screen, the more a cover turns away, smaller in
 * perspective and shorter as it tilts. Each one shrinks toward its own center, so it stays in its
 * column and under its name. Toward the top and bottom, they break into pixels like the Work
 * tape's top.
 *
 * The covers stay laid out in the page (Trials.astro), invisible: they keep the hover and the
 * links, and are drawn here over them (lib/mediaPlane). Each of a trial's media is a cover: only
 * the one shown is drawn, the others have the `invisible` class.
 */

// ─── Cylinder ─────────────────────────────────────────────────────────────────────────────────
// Its radius, a share of the screen's height. Smaller = a tighter bend. Past a quarter turn
// (radius × 1.57 from the middle) the covers stop turning
const RADIUS = 1.9;
// Field of view of the camera, in degrees: the higher, the smaller the covers get as they turn
// away. The middle of the screen stays at its page size whatever the value
const FOV = 90;
// How much the covers get shorter as they tilt: 1 like a real cylinder, 0 only smaller
const TILT = 10.1;

// ─── Vignette ─────────────────────────────────────────────────────────────────────────────────
// Toward the top and bottom of the screen only. Distances from its middle: 0 the middle, 1 the top
// or bottom edge
// They break into pixels between these, like the Work tape's top: sharp until the first, gone at
// the second
const VIGNETTE_START = 0.5;
const VIGNETTE_END = 1.2;
// The tiles, their blocks and how scattered they go: the hero name's (lib/pixelText)

// ─── Look ─────────────────────────────────────────────────────────────────────────────────────
// Shown until a cover loads, and its outline (CSS variables of styles/colors.css)
const PLACEHOLDER_COLOR = '--color-light';
const LINE_COLOR = '--color-light';
// Width of the outline, in px. 0 = none
const LINE_WIDTH = 0;

const vertexShader = /* glsl */ `
  uniform vec4 uRect;
  uniform vec2 uViewport;
  uniform float uRadius;   // in px
  uniform float uDistance; // from the camera to the screen, in px
  uniform float uTilt;
  varying vec2 vUv;
  varying float vMediaEdge;
  varying float vMediaSide;

  void main() {
    vUv = uv;
    vec2 point = uRect.xy + vec2(uv.x, 1.0 - uv.y) * uRect.zw;
    // -1 to 1 down the screen at the cover's center: the whole cover breaks by it (lib/mediaPlane)
    vMediaEdge = abs((uRect.y + uRect.w * 0.5) / uViewport.y * 2.0 - 1.0);
    // From its top over the middle of the screen, from its bottom under it
    vMediaSide = uRect.y + uRect.w * 0.5 < uViewport.y * 0.5 ? 1.0 : -1.0;
    // Its turn on the cylinder, from its distance to the middle of the screen along it: pushed
    // back by the turn, smaller in perspective, shorter as it tilts. Around the cover's own
    // center, not the screen's: it stays in its column
    float angle = clamp((point.y - uViewport.y * 0.5) / uRadius, -1.5707963, 1.5707963);
    float depth = uRadius * (1.0 - cos(angle));
    float scale = uDistance / (uDistance + depth);
    vec2 center = uRect.xy + uRect.zw * 0.5;
    point = center + (point - center) * scale * vec2(1.0, mix(1.0, cos(angle), uTilt));
    vec2 screen = point / uViewport * 2.0 - 1.0;
    gl_Position = vec4(screen.x, -screen.y, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  ${MEDIA_GLSL}
  ${BREAK_GLSL}
  uniform vec2 uVignette;
  varying vec2 vUv;
  varying float vMediaEdge;
  varying float vMediaSide;

  void main() {
    prepareMedia(vUv);
    float heat;
    float amount = clamp((vMediaEdge - uVignette.x) / (uVignette.y - uVignette.x), 0.0, 1.0);
    vec4 broken = breakMedia(vUv, amount, vMediaSide, heat);
    if (broken.a <= 0.0) discard;
    // Outlined, not once it breaks
    vec3 color = mix(broken.rgb, uLine, getBorder(vUv) * step(heat, 0.0));
    gl_FragColor = vec4(color, broken.a);
  }
`;

/**
 * @param items the covers, every media of every trial ([data-trial-frame])
 * @returns null without WebGL: the covers then show as they are
 */
export function createTrialsLens(items) {
  let renderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    return null;
  }
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  // Over the whole screen, shown while the section is (`show`)
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    visibility: 'hidden'
  });
  document.body.append(canvas);

  const scene = new Scene();
  // Unused: the vertex shader places the covers on the screen itself
  const camera = new OrthographicCamera();
  const shared = {
    uViewport: { value: new Vector2(1, 1) },
    uRadius: { value: 1 },
    uDistance: { value: 1 },
    uTilt: { value: TILT },
    uVignette: { value: new Vector2(VIGNETTE_START, VIGNETTE_END) },
    uPlaceholder: { value: getThemeColor(PLACEHOLDER_COLOR) },
    uLine: { value: getThemeColor(LINE_COLOR) },
    uLineWidth: { value: LINE_WIDTH }
  };

  const geometry = new PlaneGeometry(1, 1, 24, 24);
  const covers = items.map((item, index) => {
    // An image is drawn at its width on screen
    const plane = createMediaPlane(item, () => item.offsetWidth * renderer.getPixelRatio());
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        ...shared,
        ...plane.uniforms,
        ...createBreakUniforms(index)
      },
      transparent: true
    });
    const mesh = new Mesh(geometry, material);
    // Always drawn: it's moved in the shader, its bounds don't say where
    mesh.frustumCulled = false;
    scene.add(mesh);
    item.style.opacity = '0';
    return { ...plane, material, mesh };
  });

  /** After a resize: the canvas follows the screen, the images are drawn again at their width */
  const resize = () => {
    // Its size on the page: the screen without the scrollbar (innerWidth counts it)
    const { clientWidth, clientHeight } = canvas;
    renderer.setSize(clientWidth, clientHeight, false);
    shared.uViewport.value.set(clientWidth, clientHeight);
    shared.uRadius.value = RADIUS * clientHeight;
    shared.uDistance.value = clientHeight / 2 / Math.tan((FOV * Math.PI) / 360);
    covers.forEach((cover) => cover.rasterize());
  };

  const draw = () => {
    covers.forEach((cover) => {
      const box = cover.item.getBoundingClientRect();
      cover.uniforms.uRect.value.set(box.left, box.top, box.width, box.height);
      cover.update(box, box.bottom > 0 && box.top < shared.uViewport.value.y);
      // A trial's other media, stacked under the one shown (Trials.astro): not drawn
      cover.mesh.visible = !cover.item.classList.contains('invisible');
    });
    renderer.render(scene, camera);
  };

  const show = (isShown) => {
    canvas.style.visibility = isShown ? 'visible' : 'hidden';
  };

  resize();
  return { resize, draw, show };
}
