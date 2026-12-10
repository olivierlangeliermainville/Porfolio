/**
 * WebGL version of the Capabilities roll, where the browser supports the HTML-in-canvas API
 * (Chrome and Edge 157+, https://github.com/WICG/html-in-canvas). Used by scripts/index.js.
 * The section's children move into a canvas, which draws them bent smoothly on roll.js's cylinder
 * (instead of turning each [data-roll] in CSS) and breaks them into pixels near the top and bottom
 * of the screen (lib/mediaPlane's BREAK_GLSL). Depends on GSAP's ScrollTrigger for refreshes.
 *
 * The HTML stays real: laid out inside the canvas, selectable, read by screen readers, and redrawn
 * when it changes (hover, entrances). The pointer hits it where it would be flat.
 *
 * Layout: the canvas is one screen tall and sticky inside a track as tall as the content. It
 * draws the slice of content the screen shows; the content is shifted up by the same amount with
 * `top` so its boxes stay where they'd be in the page (for the scroll animations that measure them).
 * Not with a transform: Chrome only paints content near the canvas, ignoring transforms, so past
 * ~4000px down the slice came out empty.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { BREAK_GLSL, createBreakUniforms } from '@/lib/mediaPlane';

gsap.registerPlugin(ScrollTrigger);

// ─── Vignette ─────────────────────────────────────────────────────────────────────────────────
// Distance from the cylinder's middle where the pixel break starts, and where it's fully gone,
// in half-screen heights (0 = middle, 1 = top or bottom edge of the screen)
const VIGNETTE_START = 0.8;
const VIGNETTE_END = 1.3;
// Seed of the break's noise: where its blobs fall
const BREAK_SEED = 3;

// ─── Mesh and texture ─────────────────────────────────────────────────────────────────────────
// Horizontal strips of the mesh. More = smoother curve
const MESH_ROWS = 320;
// Content drawn above and below the screen, in screen heights (the bend pulls it into view)
const TEXTURE_MARGIN = 0.5;
// Highest device pixel ratio rendered
const MAX_PIXEL_RATIO = 2;
// Radius used while there's no cylinder (flat), in px: so large nothing turns
const FLAT_RADIUS = 1e7;
// uBandRows value meaning "no band": outside the texture's 0–1 rows
const NO_BAND_ROWS = 2;

// ─── Antialiasing ─────────────────────────────────────────────────────────────────────────────
// Near the top and bottom the content turns edge on, so one screen pixel covers many content
// rows, which flicker as it rolls. Samples averaged across those rows per pixel (more = smoother, slower)
const SQUEEZE_SAMPLES = 8;
// Content rows per screen pixel at which the content starts fading, and at which it's gone
const SQUEEZE_FADE_START = 4;
const SQUEEZE_FADE_END = 14;

// Same cylinder projection as roll.js (projectOnCylinder), per mesh vertex. All in canvas px
const vertexShader = /* glsl */ `
  attribute vec2 aUv;
  uniform vec4 uRect;      // content drawn, laid flat on screen: left, top, width, height
  uniform vec4 uCanvas;    // canvas on screen: left, top, width, height
  uniform vec2 uViewport;  // screen width, height
  uniform vec2 uRadius;    // cylinder radius of the upper and lower half
  uniform vec2 uEdge;      // angle (radians) at which each half is seen edge on
  uniform float uDistance; // camera to screen
  varying vec2 vUv;
  varying float vScreenX;
  varying float vScale;

  void main() {
    vUv = aUv;
    vec2 point = uRect.xy + aUv * uRect.zw;
    // The cylinder's axis: the canvas' middle (pinned to the screen's middle, scrolling in and out
    // with the section)
    vec2 center = vec2(uViewport.x * 0.5, uCanvas.y + uCanvas.w * 0.5);
    bool isAbove = point.y < center.y;
    float radius = isAbove ? uRadius.x : uRadius.y;
    float edge = isAbove ? uEdge.x : uEdge.y;
    float angle = clamp((point.y - center.y) / radius, -edge, edge);
    float scale = uDistance / (uDistance + radius * (1.0 - cos(angle)));
    point = vec2(center.x + (point.x - center.x) * scale, center.y + radius * sin(angle) * scale);
    vScreenX = point.x;
    vScale = scale;
    vec2 local = (point - uCanvas.xy) / uCanvas.zw;
    gl_Position = vec4(local.x * 2.0 - 1.0, 1.0 - local.y * 2.0, 0.0, 1.0);
  }
`;

// Samples the content (with the band over it), averaging squeezed rows, then applies the pixel
// break and the squeeze fade. BREAK_GLSL expects uRect, sampleMedia() and sampleMediaBlock()
const fragmentShader = /* glsl */ `
  #extension GL_OES_standard_derivatives : enable
  precision highp float;
  #define SAMPLES ${SQUEEZE_SAMPLES}
  uniform sampler2D uTexture;  // the content, premultiplied
  uniform vec2 uTextureSize;   // in texture px
  uniform vec2 uVignette;      // break start and end, in half-screen heights from the middle
  uniform vec2 uBend;          // 0 flat to 1 bent: upper half, lower half
  uniform vec4 uCanvas;        // canvas on screen, in canvas px (its middle is the cylinder's)
  uniform vec2 uSqueezeFade;   // texture rows per screen pixel: fade start, fade end
  uniform vec4 uRect;          // content drawn, laid flat, in canvas px (= texture px)
  uniform vec2 uViewport;      // screen width, height, in canvas px
  uniform vec2 uLoaded;        // texture rows holding content: top, bottom (0 to 1)
  // The band (the black transition canvas inside the content), in its own texture at the same
  // rows. Drawn over the content here, so the content shows through its transparent parts
  uniform sampler2D uBand;
  uniform vec2 uBandRows;      // texture rows holding the band: top, bottom (0 to 1)
  varying vec2 vUv;
  varying float vScreenX;
  varying float vScale;

  // Height (in uv) of texture this pixel covers, for averaging squeezed rows
  float sampleSpan;
  // Alpha of the last sample (BREAK_GLSL only returns its colors)
  float sampleAlpha = 0.0;

  // Content at uv with the band over it (both premultiplied)
  vec4 sampleContent(vec2 uv) {
    vec4 color = texture2D(uTexture, uv);
    if (uv.y < uBandRows.x || uv.y > uBandRows.y) return color;
    vec4 band = texture2D(uBand, uv);
    return band + color * (1.0 - band.a);
  }

  // Average of SAMPLES samples spread evenly down the rows this pixel covers
  vec3 sampleMedia(vec2 uv) {
    vec4 color = vec4(0.0);
    for (int index = 0; index < SAMPLES; index++) {
      float offset = (float(index) + 0.5) / float(SAMPLES) - 0.5;
      color += sampleContent(uv + vec2(0.0, offset * sampleSpan));
    }
    color /= float(SAMPLES);
    sampleAlpha = color.a;
    return color.rgb;
  }

  // Average of a 'block' px square around uv: a 4 × 4 grid of samples
  vec3 sampleMediaBlock(vec2 uv, float block) {
    vec4 color = vec4(0.0);
    for (int x = 0; x < 4; x++) {
      for (int y = 0; y < 4; y++) {
        vec2 offset = (vec2(float(x), float(y)) + 0.5) / 4.0 - 0.5;
        color += sampleContent(uv + offset * block / uTextureSize);
      }
    }
    color /= 16.0;
    sampleAlpha = color.a;
    return color.rgb;
  }

  ${BREAK_GLSL}

  void main() {
    // Source x in the content: this pixel's screen x, unscaled. Computed per pixel because
    // interpolating it from the corners would shear each strip (a trapezoid) along its diagonal.
    // Source y interpolates correctly: each strip's edges are level
    float centerX = uViewport.x * 0.5;
    vec2 source = vec2((centerX + (vScreenX - centerX) / vScale - uRect.x) / uRect.z, vUv.y);
    float rowsPerPixel = fwidth(source.y) * uTextureSize.y;
    sampleSpan = max(rowsPerPixel, 1.0) / uTextureSize.y;

    // Pixel break, per tile: by how far the tile's center (laid flat) is from the cylinder's
    // middle, so its blocks stay on one grid. Breaks from the top above the middle and from the
    // bottom below it (BREAK_GLSL's uv points up, this one down)
    float tileY = uRect.y + (floor(source.y * uRect.w / uTile) + 0.5) * uTile;
    float centerY = uCanvas.y + uCanvas.w * 0.5;
    float distanceFromCenter = abs(tileY - centerY) / (uViewport.y * 0.5);
    bool isAbove = tileY < centerY;
    float vignette = clamp((distanceFromCenter - uVignette.x) / (uVignette.y - uVignette.x), 0.0, 1.0);
    float breakAmount = vignette * (isAbove ? uBend.x : uBend.y);
    float heat;
    vec4 broken = breakMedia(source, breakAmount, isAbove ? -1.0 : 1.0, heat);

    // Colors are premultiplied. Where the content is broken away or too squeezed, show the band
    // alone if it's there (its black stays black instead of the white sheet showing through).
    // Nothing outside the loaded rows (above the section's top, below its end)
    float shown = broken.a * (1.0 - smoothstep(uSqueezeFade.x, uSqueezeFade.y, rowsPerPixel));
    vec4 band = source.y < uBandRows.x || source.y > uBandRows.y ? vec4(0.0) : texture2D(uBand, source);
    vec4 color = vec4(broken.rgb, sampleAlpha) * shown + band * (1.0 - shown);
    gl_FragColor = color * step(uLoaded.x, source.y) * step(source.y, uLoaded.y);
  }
`;

/**
 * Moves the section's children into a WebGL canvas. Call it before anything measures the section.
 *
 * @param section the Capabilities section
 * @returns `{ draw }`: call draw(cylinder) every frame while the roll is on screen, with what
 * roll.js's draw() returns (null = flat). Returns null where the browser can't: use the CSS roll
 */
export function createCapabilitiesCanvas(section) {
  // Builds that ship the methods behind a flag don't support the attribute, so test both
  const featureProbe = document.createElement('canvas');
  featureProbe.setAttribute('content', 'drawable');
  if (
    featureProbe.content !== 'drawable' ||
    !('requestPaint' in HTMLCanvasElement.prototype) ||
    !('texElementSubImage2D' in WebGLRenderingContext.prototype)
  ) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.setAttribute('content', 'drawable');
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
  // fwidth() for the antialiasing (available in every browser that has HTML-in-canvas)
  if (!gl?.getExtension('OES_standard_derivatives')) return null;

  // ------ DOM ----------------------------------------------------------------------------------
  // content (the section's children) → canvas (sticky, one screen tall) → track (content height)
  const content = document.createElement('div');
  content.setAttribute('drawable', '');
  // Full width (inside a canvas it would shrink to fit); shifted with `top` (see updateSlice)
  Object.assign(content.style, { position: 'relative', width: '100%' });
  content.append(...section.children);
  canvas.append(content);
  const track = document.createElement('div');
  track.append(canvas);
  section.append(track);
  // Above the center grid lines (z-30, UI/GridLines) like the page's boxes. Clipped: the content
  // overflows the canvas and would lengthen the page
  Object.assign(track.style, { position: 'relative', zIndex: '50', overflow: 'clip' });
  Object.assign(canvas.style, { display: 'block', position: 'sticky', top: '0', width: '100%', height: '100svh' });
  // Set now, before anything measures the page: otherwise the track is one screen tall until the
  // ResizeObserver runs, and the sections below jump
  track.style.height = `${content.offsetHeight}px`;

  // ------ WEBGL SETUP --------------------------------------------------------------------------
  const compileShader = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(shader));
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vertexShader));
  gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fragmentShader));
  gl.linkProgram(program);
  gl.useProgram(program);
  const uniform = (name) => gl.getUniformLocation(program, name);

  // Two triangles per strip, full width: across a strip the bend is a straight line
  const uvs = [];
  for (let row = 0; row < MESH_ROWS; row++) {
    const top = row / MESH_ROWS;
    const bottom = (row + 1) / MESH_ROWS;
    uvs.push(0, top, 1, top, 0, bottom, 0, bottom, 1, top, 1, bottom);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uvs), gl.STATIC_DRAW);
  const uvAttribute = gl.getAttribLocation(program, 'aUv');
  gl.enableVertexAttribArray(uvAttribute);
  gl.vertexAttribPointer(uvAttribute, 2, gl.FLOAT, false, 0, 0);

  // Content texture, on unit 0
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.uniform2f(uniform('uVignette'), VIGNETTE_START, VIGNETTE_END);
  gl.uniform2f(uniform('uSqueezeFade'), SQUEEZE_FADE_START, SQUEEZE_FADE_END);
  // The break's uniforms come as three.js values: numbers, Vector2s and a Vector4
  Object.entries(createBreakUniforms(BREAK_SEED)).forEach(([name, { value }]) => {
    const location = uniform(name);
    if (typeof value === 'number') gl.uniform1f(location, value);
    else if ('w' in value) gl.uniform4f(location, value.x, value.y, value.z, value.w);
    else gl.uniform2f(location, value.x, value.y);
  });
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  // ------ SIZE ---------------------------------------------------------------------------------
  // Canvas in device px; texture as wide, and taller by the margins (reallocated on resize)
  let pixelRatio = 1;
  let margin = 0; // TEXTURE_MARGIN in CSS px
  let textureWidth = 0;
  let textureHeight = 0;
  let isResized = true;
  const resizeObserver = new ResizeObserver(() => {
    // The sections below move with the track: let the scroll animations measure again
    const contentHeight = `${content.offsetHeight}px`;
    if (track.style.height !== contentHeight) {
      track.style.height = contentHeight;
      ScrollTrigger.refresh();
    }
    pixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    canvas.width = Math.round(canvas.clientWidth * pixelRatio);
    canvas.height = Math.round(canvas.clientHeight * pixelRatio);
    margin = Math.round(canvas.clientHeight * TEXTURE_MARGIN);
    isResized = true;
    canvas.requestPaint();
  });
  resizeObserver.observe(content);
  resizeObserver.observe(canvas);

  // ------ SLICE --------------------------------------------------------------------------------
  // Top of the content slice shown on the canvas, in CSS px: how far the track has scrolled past
  // the top of the screen while the canvas is pinned. The content moves up by as much so its
  // boxes stay where they'd be in the page. Updated on every scroll (scroll animations measure the
  // content even while the roll isn't drawn) and before ScrollTrigger measures
  let sliceTop = 0;
  let isSliceChanged = true;
  const updateSlice = () => {
    const maxSliceTop = Math.max(0, content.offsetHeight - canvas.clientHeight);
    const nextSliceTop = gsap.utils.clamp(0, maxSliceTop, -track.getBoundingClientRect().top);
    if (nextSliceTop === sliceTop) return;
    sliceTop = nextSliceTop;
    isSliceChanged = true;
    content.style.top = `${-sliceTop}px`;
  };
  window.addEventListener('scroll', updateSlice, { passive: true });
  ScrollTrigger.addEventListener('refreshInit', updateSlice);
  updateSlice();

  // ------ BAND ---------------------------------------------------------------------------------
  // The black transition canvas in the content ([data-dark-edge], drawn by Home/DarkSections)
  // isn't captured with the HTML and changes without the browser noticing: DarkSections fires
  // `rollchange` instead. Its part inside the slice is copied (through bandSlice) into a texture
  // of its own, so a band-only change skips re-copying the HTML, the slow part
  const bandCanvas = content.querySelector('canvas');
  const bandSlice = document.createElement('canvas');
  const bandSliceContext = bandSlice.getContext('2d');
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(uniform('uTexture'), 0);
  gl.uniform1i(uniform('uBand'), 1);
  gl.uniform2f(uniform('uBandRows'), NO_BAND_ROWS, NO_BAND_ROWS);
  let isBandChanged = false;
  content.addEventListener('rollchange', () => {
    isBandChanged = true;
    canvas.requestPaint();
  });

  // ------ PAINT --------------------------------------------------------------------------------
  // Latest cylinder from draw(); null = flat
  let cylinder = null;
  // Texture rows holding content: top, bottom (0 to 1)
  let loadedRows = [0, 0];

  // At most once a frame, when the content changes or draw() asks: refresh the textures if
  // needed, then draw the mesh bent
  canvas.addEventListener('paint', (event) => {
    const { width, height } = canvas;
    if (!width || !height) return;
    // Use this frame's slice: the scroll event can lag a frame behind the sticky canvas (which the
    // browser moves on its own), and the content would jump
    updateSlice();

    const isHtmlChanged = isResized || isSliceChanged || event.changedElements?.length;
    if (isHtmlChanged || isBandChanged) {
      if (isResized) {
        textureWidth = width;
        textureHeight = Math.round((canvas.clientHeight + margin * 2) * pixelRatio);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, textureWidth, textureHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.activeTexture(gl.TEXTURE1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, textureWidth, textureHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.activeTexture(gl.TEXTURE0);
      }
      if (isResized || isSliceChanged) {
        // Pointer hit-testing: place the content where it is flat, i.e. shifted by the slice. In
        // CSS px, not canvas px (scaled by the ratio, boxes measured twice as far)
        const geometry = { canvasTransform: new DOMMatrix().translate(0, -sliceTop) };
        if (canvas.updateElementGeometry) canvas.updateElementGeometry(content, geometry);
        else gl.updateElementGeometry?.(content, geometry);
      }
      isResized = false;
      isSliceChanged = false;
      isBandChanged = false;

      // Content range to load: the slice plus margins, clamped to the content, in CSS px
      const loadedTop = Math.max(0, sliceTop - margin);
      const loadedBottom = Math.min(content.offsetHeight, sliceTop + canvas.clientHeight + margin);
      // The texture starts `margin` above the slice: content y → texture y is (y - sliceTop + margin)
      const textureSpan = canvas.clientHeight + margin * 2;
      loadedRows = [(loadedTop - sliceTop + margin) / textureSpan, (loadedBottom - sliceTop + margin) / textureSpan];
      if (isHtmlChanged && loadedBottom > loadedTop) {
        gl.texElementSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          Math.round((loadedTop - sliceTop + margin) * pixelRatio),
          content,
          {
            sx: 0,
            sy: loadedTop,
            swidth: canvas.clientWidth,
            sheight: loadedBottom - loadedTop,
            width: textureWidth,
            height: Math.round((loadedBottom - loadedTop) * pixelRatio)
          }
        );
      }

      // The band's part inside the loaded range, into its texture, and its rows for the shader
      const bandTop = bandCanvas ? Math.max(loadedTop, bandCanvas.offsetTop) : 0;
      const bandBottom = bandCanvas ? Math.min(loadedBottom, bandCanvas.offsetTop + bandCanvas.offsetHeight) : 0;
      const bandTextureY = Math.round((bandTop - sliceTop + margin) * pixelRatio);
      const bandSliceHeight = Math.min(Math.round((bandBottom - bandTop) * pixelRatio), textureHeight - bandTextureY);
      if (bandCanvas?.height && bandSliceHeight > 0) {
        // Resize only when needed: resizing reallocates it
        if (bandSlice.width !== textureWidth || bandSlice.height !== bandSliceHeight) {
          Object.assign(bandSlice, { width: textureWidth, height: bandSliceHeight });
        }
        // Band canvas px per CSS px
        const bandScale = bandCanvas.height / bandCanvas.offsetHeight;
        bandSliceContext.clearRect(0, 0, bandSlice.width, bandSlice.height);
        bandSliceContext.drawImage(
          bandCanvas,
          0,
          (bandTop - bandCanvas.offsetTop) * bandScale,
          bandCanvas.width,
          (bandBottom - bandTop) * bandScale,
          0,
          0,
          bandSlice.width,
          bandSlice.height
        );
        gl.activeTexture(gl.TEXTURE1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, bandTextureY, gl.RGBA, gl.UNSIGNED_BYTE, bandSlice);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform2f(
          uniform('uBandRows'),
          bandTextureY / textureHeight,
          (bandTextureY + bandSliceHeight) / textureHeight
        );
      } else {
        gl.uniform2f(uniform('uBandRows'), NO_BAND_ROWS, NO_BAND_ROWS);
      }
    }

    const canvasBox = canvas.getBoundingClientRect();
    const viewport = document.documentElement;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // Everything in canvas px, like the break's tile and block sizes (as on the trials' covers)
    gl.uniform4f(
      uniform('uCanvas'),
      canvasBox.left * pixelRatio,
      canvasBox.top * pixelRatio,
      canvasBox.width * pixelRatio,
      canvasBox.height * pixelRatio
    );
    gl.uniform4f(
      uniform('uRect'),
      canvasBox.left * pixelRatio,
      (canvasBox.top - margin) * pixelRatio,
      canvasBox.width * pixelRatio,
      (canvasBox.height + margin * 2) * pixelRatio
    );
    gl.uniform2f(uniform('uLoaded'), loadedRows[0], loadedRows[1]);
    gl.uniform2f(uniform('uViewport'), viewport.clientWidth * pixelRatio, viewport.clientHeight * pixelRatio);
    gl.uniform2f(
      uniform('uRadius'),
      (cylinder?.radius.top ?? FLAT_RADIUS) * pixelRatio,
      (cylinder?.radius.bottom ?? FLAT_RADIUS) * pixelRatio
    );
    gl.uniform1f(uniform('uDistance'), (cylinder?.distance ?? 1) * pixelRatio);
    gl.uniform2f(uniform('uEdge'), cylinder?.edge.top ?? Math.PI / 2, cylinder?.edge.bottom ?? Math.PI / 2);
    gl.uniform2f(uniform('uBend'), cylinder?.bend.top ?? 0, cylinder?.bend.bottom ?? 0);
    gl.uniform2f(uniform('uTextureSize'), textureWidth, textureHeight);
    gl.drawArrays(gl.TRIANGLES, 0, MESH_ROWS * 6);
  });

  return {
    draw: (nextCylinder) => {
      updateSlice();
      cylinder = nextCylinder;
      canvas.requestPaint();
    }
  };
}
