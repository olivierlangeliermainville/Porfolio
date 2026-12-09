/**
 * What I do (Capabilities.astro) drawn in WebGL from its own HTML, where the browser can (the
 * HTML-in-canvas API: Chrome and Edge 157+). The section's content moves into a canvas, which
 * draws it on the cylinder of capabilitiesRoll.js: bent smoothly, not card by card like the CSS
 * roll, and breaking into pixels toward the top and bottom of the screen.
 *
 * The HTML stays the real thing: laid out in the canvas, selectable, read by screen readers, the
 * hover and the tools' slide in redraw it. The cursor hits it where it would be flat (the bend
 * moves the texts a little from there toward the edges).
 *
 * The section is several screens tall: the canvas is only the screen's size, held on it (sticky)
 * in a track as tall as the content, and draws the slice of the content the screen shows. The
 * content is moved up by as much (a relative top): its boxes stay where they'd be in the page, for
 * the scroll animations that measure them. Not a transform: Chrome only paints the content near
 * the canvas, ignoring transforms, so past ~4000px down the slice drawn came out empty.
 *
 * https://github.com/WICG/html-in-canvas
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { BREAK_GLSL, createBreakUniforms } from '@/lib/mediaPlane';

gsap.registerPlugin(ScrollTrigger);

// ─── Vignette ─────────────────────────────────────────────────────────────────────────────────
// Distances from the middle of the screen, 0 the middle, 1 the top or bottom edge: it breaks into
// pixels between these, sharp until the first, gone at the second. The break itself, its tiles
// and blocks, is the trials' covers' (lib/mediaPlane's BREAK_GLSL)
const VIGNETTE_START = 0.8;
const VIGNETTE_END = 1.3;
// The break's seed: where its blobs fall
const SEED = 3;
// Rows of the mesh: more, a smoother curve
const ROWS = 320;
// Content drawn past the top and bottom of the screen, a share of its height: the bend pulls it in
const MARGIN = 0.5;

// ─── Antialiasing ─────────────────────────────────────────────────────────────────────────────
// Toward the top and bottom the content turns edge on: a pixel of the screen covers many rows of
// it, which flicker as it rolls. Each pixel averages this many samples across the rows it covers
// (more = smoother, slower)
const SAMPLES = 8;
// Rows of the content per pixel of the screen from which it fades, and at which it's gone: too
// squeezed to read, past what the samples can smooth
const SQUEEZE_FADE_START = 4;
const SQUEEZE_FADE_END = 14;

const vertexShader = /* glsl */ `
  attribute vec2 aUv;
  uniform vec4 uRect;      // the content drawn, on screen flat, in canvas px: left, top, width, height
  uniform vec4 uCanvas;    // the canvas on screen, in canvas px
  uniform vec2 uViewport;
  uniform vec2 uRadius;    // in px, of the upper half and the lower half
  uniform vec2 uEdge;      // the turns at which they're seen edge on: past them, around the back
  uniform float uDistance; // from the camera to the screen, in px
  varying vec2 vUv;
  varying float vScreenX;
  varying float vScale;

  void main() {
    vUv = aUv;
    vec2 point = uRect.xy + aUv * uRect.zw;
    // The cylinder's middle: the canvas', held in the middle of the screen, scrolling in and out
    // with the section
    vec2 center = vec2(uViewport.x * 0.5, uCanvas.y + uCanvas.w * 0.5);
    // Its turn on the cylinder, pushed back by it: smaller in perspective toward its middle,
    // closer together as it tilts (capabilitiesRoll.js's roll()). Each half its own bend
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

const fragmentShader = /* glsl */ `
  #extension GL_OES_standard_derivatives : enable
  precision highp float;
  #define SAMPLES ${SAMPLES}
  uniform sampler2D uTexture;
  uniform vec2 uTextureSize; // in px of the texture
  uniform vec2 uVignette;
  uniform vec2 uBend;        // 0 flat to 1 bent: the upper half and the lower half
  uniform vec4 uCanvas;      // the canvas on screen, in canvas px: its middle is the cylinder's
  uniform vec2 uSqueezeFade; // rows of the texture per pixel: start and end of the fade
  uniform vec4 uRect;        // the content drawn, laid flat, in canvas px: its px are the texture's
  uniform vec2 uViewport;
  uniform vec2 uLoaded;      // the rows of the texture with content: top and bottom, 0 to 1
  varying vec2 vUv;
  varying float vScreenX;
  varying float vScale;

  // Down the texture, the share this pixel covers: its rows averaged where it's squeezed
  float span;
  // The opacity of the last sample: the break (BREAK_GLSL) keeps only the colors
  float sampleAlpha;

  // The content's rows this pixel covers, averaged: a sample in the middle of each of SAMPLES
  // equal parts
  vec3 sampleMedia(vec2 uv) {
    vec4 color = vec4(0.0);
    for (int index = 0; index < SAMPLES; index++) {
      float offset = (float(index) + 0.5) / float(SAMPLES) - 0.5;
      color += texture2D(uTexture, uv + vec2(0.0, offset * span));
    }
    color /= float(SAMPLES);
    sampleAlpha = color.a;
    return color.rgb;
  }

  // The average of a 'block' px square around uv: 4 × 4 samples across it
  vec3 sampleMediaBlock(vec2 uv, float block) {
    vec4 color = vec4(0.0);
    for (int x = 0; x < 4; x++) {
      for (int y = 0; y < 4; y++) {
        vec2 offset = (vec2(float(x), float(y)) + 0.5) / 4.0 - 0.5;
        color += texture2D(uTexture, uv + offset * block / uTextureSize);
      }
    }
    color /= 16.0;
    sampleAlpha = color.a;
    return color.rgb;
  }

  ${BREAK_GLSL}

  void main() {
    // Across, where this pixel comes from in the content: its x on screen, unscaled. Interpolated
    // from the corners, a row (a trapezoid, narrower on one side) would shear along the diagonal
    // of its two triangles. Down, the interpolation is right: each row's edges are level
    float centerX = uViewport.x * 0.5;
    vec2 source = vec2((centerX + (vScreenX - centerX) / vScale - uRect.x) / uRect.z, vUv.y);
    float rows = fwidth(source.y) * uTextureSize.y;
    span = max(rows, 1.0) / uTextureSize.y;

    // The break, like the trials' covers, by tile: each one by how far its center is from the
    // cylinder's middle, laid flat, so its blocks stay on one grid. From the top over the middle
    // (the break's uv is up, this one down)
    float tileY = uRect.y + (floor(source.y * uRect.w / uTile) + 0.5) * uTile;
    float centerY = uCanvas.y + uCanvas.w * 0.5;
    float edge = abs(tileY - centerY) / (uViewport.y * 0.5);
    bool isAbove = tileY < centerY;
    float amount = clamp((edge - uVignette.x) / (uVignette.y - uVignette.x), 0.0, 1.0) * (isAbove ? uBend.x : uBend.y);
    float heat;
    vec4 broken = breakMedia(source, amount, isAbove ? -1.0 : 1.0, heat);

    // The texture's colors are premultiplied by their alpha. Faded where it's too squeezed, and
    // nothing past the content (above the section's top, below its end)
    float fade = broken.a * (1.0 - smoothstep(uSqueezeFade.x, uSqueezeFade.y, rows));
    fade *= step(uLoaded.x, source.y) * step(source.y, uLoaded.y);
    gl_FragColor = vec4(broken.rgb, sampleAlpha) * fade;
  }
`;

/**
 * Moves the section's content into the canvas. Call before anything measures it
 *
 * @param section the section, its children go in the canvas
 * @returns `{ draw }`, draw(cylinder) every frame while it's on screen with what
 * capabilitiesRoll's draw() returns (null flat). null where the browser can't: use the CSS roll
 */
export function createCapabilitiesCanvas(section) {
  // The method alone isn't enough: builds that have it under a flag don't know the attribute
  const probe = document.createElement('canvas');
  probe.setAttribute('content', 'drawable');
  if (
    probe.content !== 'drawable' ||
    !('requestPaint' in HTMLCanvasElement.prototype) ||
    !('texElementSubImage2D' in WebGLRenderingContext.prototype)
  ) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.setAttribute('content', 'drawable');
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
  // fwidth(), for the antialiasing: in every WebGL browser that draws HTML in a canvas
  if (!gl?.getExtension('OES_standard_derivatives')) return null;

  // The content in the canvas, laid out at its width. The track as tall as the content, over the
  // center grid lines (z-30, UI/GridLines): its dark boxes hide them like in the page. Clipped:
  // the content runs past the canvas, it would make the page longer
  const content = document.createElement('div');
  content.setAttribute('drawable', '');
  // Moved by its top (see updateSlice), as wide as the canvas: in it, it would shrink to its content
  Object.assign(content.style, { position: 'relative', width: '100%' });
  content.append(...section.children);
  canvas.append(content);
  const track = document.createElement('div');
  track.append(canvas);
  section.append(track);
  Object.assign(track.style, { position: 'relative', zIndex: '50', overflow: 'clip' });
  Object.assign(canvas.style, { display: 'block', position: 'sticky', top: '0', width: '100%', height: '100svh' });
  // Right away, before anything below measures the page: otherwise the track is a screen tall
  // until the observer runs, and the sections after it jump
  track.style.height = `${content.offsetHeight}px`;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(shader));
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexShader));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentShader));
  gl.linkProgram(program);
  gl.useProgram(program);
  const uniform = (name) => gl.getUniformLocation(program, name);

  // Two triangles per row, the full width: across it, the bend is a straight line
  const uvs = [];
  for (let row = 0; row < ROWS; row++) {
    const top = row / ROWS;
    const bottom = (row + 1) / ROWS;
    uvs.push(0, top, 1, top, 0, bottom, 0, bottom, 1, top, 1, bottom);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uvs), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'aUv');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.uniform2f(uniform('uVignette'), VIGNETTE_START, VIGNETTE_END);
  gl.uniform2f(uniform('uSqueezeFade'), SQUEEZE_FADE_START, SQUEEZE_FADE_END);
  // The break's values: numbers, Vector2s and a Vector4 (three.js)
  Object.entries(createBreakUniforms(SEED)).forEach(([name, { value }]) => {
    const location = uniform(name);
    if (typeof value === 'number') gl.uniform1f(location, value);
    else if ('w' in value) gl.uniform4f(location, value.x, value.y, value.z, value.w);
    else gl.uniform2f(location, value.x, value.y);
  });
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  // The canvas in device px, the texture allocated as wide and taller by the margins when it
  // changes. The track as tall as the content
  let ratio = 1;
  let margin = 0;
  let textureWidth = 0;
  let textureHeight = 0;
  let isResized = true;
  const resizeObserver = new ResizeObserver(() => {
    // The sections after it move with it: the scroll animations measure again
    const height = `${content.offsetHeight}px`;
    if (track.style.height !== height) {
      track.style.height = height;
      ScrollTrigger.refresh();
    }
    ratio = Math.min(window.devicePixelRatio, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    margin = Math.round(canvas.clientHeight * MARGIN);
    isResized = true;
    canvas.requestPaint();
  });
  resizeObserver.observe(content);
  resizeObserver.observe(canvas);

  // The slice of the content on the canvas, in px from its top: how far the track has gone past
  // the top of the screen, while the canvas is held. The content moved up as much, so its boxes
  // show where they'd be in the page. On every scroll (the scroll animations measure the content
  // even while the roll isn't drawn) and before ScrollTrigger measures
  let slice = 0;
  let isSliceChanged = true;
  const updateSlice = () => {
    const next = gsap.utils.clamp(0, Math.max(0, content.offsetHeight - canvas.clientHeight), -track.getBoundingClientRect().top);
    if (next === slice) return;
    slice = next;
    isSliceChanged = true;
    content.style.top = `${-slice}px`;
  };
  window.addEventListener('scroll', updateSlice, { passive: true });
  ScrollTrigger.addEventListener('refreshInit', updateSlice);
  updateSlice();

  // The last cylinder from draw(): flat until then
  let cylinder = null;
  // The rows of the texture with content, 0 to 1
  let loaded = [0, 0];

  // Once a frame at most, when the content looks different or draw() asks: the content copied in
  // the texture if it changed, then drawn bent
  canvas.addEventListener('paint', (event) => {
    const { width, height } = canvas;
    if (!width || !height) return;
    // The slice of this very frame: from a scroll event, it can be a frame behind the sticky
    // canvas, which the browser holds on its own, and the content would jump with the page
    updateSlice();

    if (isResized || isSliceChanged || event.changedElements?.length) {
      if (isResized) {
        textureWidth = width;
        textureHeight = Math.round((canvas.clientHeight + margin * 2) * ratio);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, textureWidth, textureHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      if (isResized || isSliceChanged) {
        // The cursor hits the content where it would be flat: its slice. In CSS px, not the
        // canvas': scaled by its ratio, the boxes (and the scroll animations measuring them) were
        // twice as far
        const geometry = { canvasTransform: new DOMMatrix().translate(0, -slice) };
        if (canvas.updateElementGeometry) canvas.updateElementGeometry(content, geometry);
        else gl.updateElementGeometry?.(content, geometry);
      }
      isResized = false;
      isSliceChanged = false;
      // The slice on screen and the margins around it, where there's content, in px of the content
      const top = Math.max(0, slice - margin);
      const bottom = Math.min(content.offsetHeight, slice + canvas.clientHeight + margin);
      const span = canvas.clientHeight + margin * 2;
      loaded = [(top - slice + margin) / span, (bottom - slice + margin) / span];
      if (bottom > top) {
        gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, Math.round((top - slice + margin) * ratio), content, {
          sx: 0,
          sy: top,
          swidth: canvas.clientWidth,
          sheight: bottom - top,
          width: textureWidth,
          height: Math.round((bottom - top) * ratio)
        });
      }
    }

    const box = canvas.getBoundingClientRect();
    const viewport = document.documentElement;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // In canvas px, the break's tiles and blocks are (like the trials' covers)
    gl.uniform4f(uniform('uCanvas'), box.left * ratio, box.top * ratio, box.width * ratio, box.height * ratio);
    gl.uniform4f(
      uniform('uRect'),
      box.left * ratio,
      (box.top - margin) * ratio,
      box.width * ratio,
      (box.height + margin * 2) * ratio
    );
    gl.uniform2f(uniform('uLoaded'), loaded[0], loaded[1]);
    gl.uniform2f(uniform('uViewport'), viewport.clientWidth * ratio, viewport.clientHeight * ratio);
    // Flat: a cylinder so big nothing turns
    gl.uniform2f(uniform('uRadius'), (cylinder?.radius.top ?? 1e7) * ratio, (cylinder?.radius.bottom ?? 1e7) * ratio);
    gl.uniform1f(uniform('uDistance'), (cylinder?.distance ?? 1) * ratio);
    gl.uniform2f(uniform('uEdge'), cylinder?.edge.top ?? Math.PI / 2, cylinder?.edge.bottom ?? Math.PI / 2);
    gl.uniform2f(uniform('uBend'), cylinder?.bend.top ?? 0, cylinder?.bend.bottom ?? 0);
    gl.uniform2f(uniform('uTextureSize'), textureWidth, textureHeight);
    gl.drawArrays(gl.TRIANGLES, 0, ROWS * 6);
  });

  return {
    draw: (nextCylinder) => {
      updateSlice();
      cylinder = nextCylinder;
      canvas.requestPaint();
    }
  };
}
